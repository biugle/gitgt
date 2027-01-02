import { isolateHistory } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useT } from '../git/i18n'
import type { EditorDocument } from '../git/lib/editorApi'
import type { useDialogNotice } from '../git/components/useDialogNotice'
import { runTextTask, textLimits } from './textTask'

export function useJsonFormat(
  file: EditorDocument | undefined,
  view: RefObject<EditorView | undefined>,
  showNotice: ReturnType<typeof useDialogNotice>['showNotice'],
) {
  const t = useT()
  const formatter = useRef<AbortController | undefined>(undefined)
  const [formatting, setFormatting] = useState(false)

  function cancelFormat() {
    formatter.current?.abort()
  }
  useLayoutEffect(
    () => () => {
      cancelFormat()
      formatter.current = undefined
    },
    [file],
  )
  async function jsonText(target: EditorView, compact: boolean) {
    if (!file || formatter.current) return
    const { doc } = target.state
    const controller = new AbortController()
    formatter.current = controller
    setFormatting(true)
    try {
      const result = await runTextTask(
        {
          kind: 'json',
          compact,
          text: doc.toString(),
          ...textLimits(file),
        },
        controller.signal,
      )
      if (
        !result ||
        controller.signal.aborted ||
        view.current !== target ||
        target.state.doc !== doc ||
        target.compositionStarted ||
        target.state.readOnly
      )
        return
      if ('text' in result) return result.text
      const error = 'error' in result && result.error
      showNotice(
        t(
          error === 'tooLarge'
            ? '编辑器文件过大'
            : error === 'tooManyLines'
              ? '编辑器行数过多'
              : error === 'timeout'
                ? '处理超时'
                : '无效的 JSON',
        ),
        'error',
      )
    } catch {
      if (!controller.signal.aborted) showNotice(t('git.actions.notice.failed'), 'error')
    } finally {
      if (formatter.current === controller) {
        formatter.current = undefined
        setFormatting(false)
      }
    }
  }

  async function applyJson(target: EditorView, compact: boolean) {
    const text = await jsonText(target, compact)
    if (text === undefined || view.current !== target) return
    if (text !== target.state.doc.toString()) {
      const tr = target.state.update({
        changes: { from: 0, to: target.state.doc.length, insert: text },
        annotations: isolateHistory.of('full'),
        userEvent: 'input.format',
      })
      if (!tr.docChanged) return
      target.dispatch(tr)
    }

    return true
  }
  return { formatting, jsonText, applyJson, cancelFormat }
}
