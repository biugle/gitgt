import { isolateHistory } from '@codemirror/commands'
import { useJsonFormat } from './useJsonFormat'
import type { Text } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { useLayoutEffect, useRef, useState } from 'react'
import { useDialogNotice } from '../git/components/useDialogNotice'
import { useT } from '../git/i18n'
import { editorApi, editorReason, type EditorDocument } from '../git/lib/editorApi'
import { editorReasonLabel } from '../git/lib/editorReasonLabel'
import { logGitError } from '../git/lib/gitErrors'
import { errorCode } from '../git/lib/ipc'
import { hasEditor, registerEditor } from './guard'

export type EditorProps = {
  historyFile?: { root: string; path: string }
  syntaxLanguage?: import('../git/lib/syntax').Language
  temporarySyntax?: boolean
  suppressErrorLog?: boolean
  root: string
  path: string
  initialDocument?: EditorDocument
  api?: {
    reveal?: typeof editorApi.reveal
    open: typeof editorApi.open
    save: (
      root: string,
      path: string,
      version: string,
      text: string,
      rawLog?: boolean,
    ) => Promise<EditorDocument>
  }
  onClose: () => void
  onSaved: () => void
}
type Answer = 'cancel' | 'save' | 'discard' | 'compact' | 'pretty'
type Question = 'close' | 'reload' | 'json' | 'changed'

export function useEditorSession({
  root,
  path,
  initialDocument,
  suppressErrorLog,
  api = editorApi,
  onClose,
  onSaved,
}: EditorProps) {
  const t = useT()
  const view = useRef<EditorView | undefined>(undefined)
  const baseline = useRef<{ doc: Text; version: string } | undefined>(undefined)
  const reading = useRef<AbortController | undefined>(undefined)
  const writing = useRef<Promise<boolean> | undefined>(undefined)
  const decision = useRef<((answer: Answer) => void) | undefined>(undefined)
  const [question, setQuestion] = useState<Question>()
  const [file, setFile] = useState(initialDocument)
  const [dirty, setDirty] = useState(false)
  const [formatted, setFormatted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(!initialDocument)
  const [failure, setFailure] = useState('')
  const [stale, setStale] = useState(false)
  const { notice, showNotice, dismissNotice } = useDialogNotice(
    null,
    loading || saving
      ? { kind: 'info', message: t(loading ? 'diff.loadingFile' : 'git.actions.environmentSaving') }
      : failure
        ? { kind: 'error', message: failure }
        : undefined,
  )

  const { formatting, jsonText, applyJson, cancelFormat } = useJsonFormat(file, view, showNotice)

  function report(error: unknown, saving: boolean) {
    const reason = editorReason(error)
    const changed = errorCode(error) === 'git.graphChanged'
    // Never log a native parser's message or its source line for configuration files.
    if (!suppressErrorLog)
      logGitError(
        { code: errorCode(error) ?? 'editor.failure' },
        root,
        saving ? 'git_editor_save' : 'git_editor_read',
      )
    if (changed) setStale(true)
    setFailure(
      changed
        ? t('编辑器外部修改')
        : reason
          ? editorReasonLabel(reason, error)
          : t(saving ? 'git.actions.notice.failed' : '编辑器加载失败'),
    )
  }

  async function load() {
    const before = view.current?.state.doc
    const controller = new AbortController()
    reading.current?.abort()
    reading.current = controller
    dismissNotice()
    setLoading(true)
    try {
      const next = await api.open(root, path, controller.signal)
      if (
        controller.signal.aborted ||
        view.current?.state.doc !== before ||
        view.current?.compositionStarted
      )
        return
      // Reload intentionally creates a fresh editor even for a cached snapshot.
      setFormatted(false)
      setFile({ ...next })
      setStale(false)
      setFailure('')
      setDirty(false)
    } catch (error) {
      if (!controller.signal.aborted) report(error, false)
    } finally {
      if (reading.current === controller) {
        reading.current = undefined
        setLoading(false)
      }
    }
  }

  function modified() {
    return !!(view.current && baseline.current && !view.current.state.doc.eq(baseline.current.doc))
  }

  const canFormat = !!file && /\.json$/i.test(file.path ?? path)

  async function formatJson(compact: boolean) {
    const target = view.current
    if (
      !target ||
      loading ||
      stale ||
      writing.current ||
      decision.current ||
      target.compositionStarted ||
      target.state.readOnly
    )
      return
    if (!canFormat || !(await applyJson(target, compact))) return
    setFormatted(!compact)
  }

  function save(): Promise<boolean> {
    if (writing.current) return writing.current
    const target = view.current
    const base = baseline.current
    if (
      !target ||
      !base ||
      target.state.readOnly ||
      target.compositionStarted ||
      reading.current ||
      formatting ||
      decision.current ||
      stale
    )
      return Promise.resolve(false)
    if (!modified() && !formatted) return Promise.resolve(true)
    const { doc } = target.state
    const rawLog: [true] | [] = file?.eol === 'raw' ? [true] : []
    const write = async () => {
      let savedDoc = doc
      if (formatted) {
        const choice = await ask('json')
        if (
          (choice !== 'pretty' && choice !== 'compact') ||
          view.current !== target ||
          target.state.doc !== doc
        )
          return false
        const json = await jsonText(target, choice === 'compact')
        if (json === undefined) return false
        if (json !== doc.toString()) savedDoc = target.state.toText(json)
      }
      setSaving(true)
      dismissNotice()
      const saved = await api.save(root, path, base.version, savedDoc.toString(), ...rawLog)
      if (view.current !== target) return false
      setFormatted(false)
      // Only synchronize a compact/formatted result after a successful write.
      // Concurrent typing keeps its own draft against the exact on-disk baseline.
      baseline.current = { doc: savedDoc, version: saved.version }
      if (target.state.doc === doc && savedDoc !== doc)
        target.dispatch({
          changes: { from: 0, to: doc.length, insert: savedDoc },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.format',
        })
      const changed = modified()
      setDirty(changed)
      setFailure('')
      if (!changed) showNotice(t('git.actions.notice.saved'), 'success')
      onSaved()
      return !changed
    }
    const request = write()
      .catch((error) => {
        if (view.current === target) report(error, true)
        return false
      })
      .finally(() => {
        writing.current = undefined
        if (view.current === target) setSaving(false)
      })
    writing.current = request
    return request
  }

  function ask(kind: Question) {
    return new Promise<Answer>((resolve) => {
      decision.current = resolve
      setQuestion(kind)
    })
  }

  function answer(value: Answer) {
    decision.current?.(value)
    decision.current = undefined
    setQuestion(undefined)
  }

  async function reload() {
    if (decision.current || writing.current || reading.current || view.current?.compositionStarted)
      return
    cancelFormat()
    const doc = view.current?.state.doc
    if (modified() && (await ask('reload')) !== 'discard') return
    if (view.current?.state.doc === doc) await load()
  }

  async function close() {
    if (decision.current || (reading.current && modified()) || view.current?.compositionStarted)
      return false
    if (writing.current && !(await writing.current)) return false
    cancelFormat()
    if (modified()) {
      const doc = view.current?.state.doc
      const choice = await ask('close')
      if (choice === 'cancel' || view.current?.state.doc !== doc) return false
      if (choice === 'save' && !(await save())) return false
      if (choice === 'discard' && !stale) {
        const controller = new AbortController()
        reading.current = controller
        setLoading(true)
        let changed = false
        try {
          const disk = await api.open(root, path, controller.signal)
          changed = disk.version !== baseline.current?.version
        } catch (error) {
          if (controller.signal.aborted) return false
          report(error, false)
          changed = true
        } finally {
          if (reading.current === controller) {
            reading.current = undefined
            setLoading(false)
          }
        }
        if (controller.signal.aborted || view.current?.state.doc !== doc) return false
        if (changed) {
          setStale(true)
          setFailure(t('编辑器外部修改'))
          if ((await ask('changed')) !== 'discard' || view.current?.state.doc !== doc) return false
        }
      }
    }
    reading.current?.abort()
    onClose()
    return true
  }
  const latestClose = useRef(close)
  useLayoutEffect(() => {
    latestClose.current = close
  })
  useLayoutEffect(() => {
    if (hasEditor()) {
      queueMicrotask(onClose)
      return
    }
    const release = registerEditor(() => latestClose.current())
    if (!file) void load()
    return () => {
      release()
      cancelFormat()
      reading.current?.abort()
      reading.current = undefined
      decision.current?.('cancel')
      decision.current = undefined
    }
  }, [])

  return {
    view,
    baseline,
    file,
    dirty,
    formatted,
    loading,
    saving,
    formatting,
    canFormat,
    formatJson,
    stale,
    notice,
    showNotice,
    dismissNotice,
    question,
    answer,
    reload,
    save,
    edited() {
      setDirty(modified())
      dismissNotice()
    },
  }
}
