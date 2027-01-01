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
  syntaxLanguage?: import('../git/lib/syntax').Language
  temporarySyntax?: boolean
  suppressErrorLog?: boolean
  root: string
  path: string
  initialDocument?: EditorDocument
  api?: {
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
type Answer = 'cancel' | 'save' | 'discard'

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
  const [question, setQuestion] = useState<'close' | 'reload'>()
  const [file, setFile] = useState(initialDocument)
  const [dirty, setDirty] = useState(false)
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
      stale
    )
      return Promise.resolve(false)
    if (!modified()) return Promise.resolve(true)
    const { doc } = target.state
    const rawLog: [true] | [] = file?.eol === 'raw' ? [true] : []
    setSaving(true)
    dismissNotice()
    const request = Promise.resolve()
      .then(() => api.save(root, path, base.version, doc.toString(), ...rawLog))
      .then(
        (saved) => {
          if (view.current !== target) return false
          // Keep undo history, selection and any edits made while this write was pending.
          baseline.current = { doc, version: saved.version }
          const changed = modified()
          setDirty(changed)
          setFailure('')
          if (!changed) showNotice(t('git.actions.notice.saved'), 'success')
          onSaved()
          return !changed
        },
        (error) => {
          if (view.current === target) report(error, true)
          return false
        },
      )
      .finally(() => {
        writing.current = undefined
        if (view.current === target) setSaving(false)
      })
    writing.current = request
    return request
  }

  function ask(kind: 'close' | 'reload') {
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
    const doc = view.current?.state.doc
    if (modified() && (await ask('reload')) !== 'discard') return
    if (view.current?.state.doc === doc) await load()
  }

  async function close() {
    if (decision.current || view.current?.compositionStarted) return false
    if (writing.current && !(await writing.current)) return false
    if (modified()) {
      const doc = view.current?.state.doc
      const choice = await ask('close')
      if (choice === 'cancel' || view.current?.state.doc !== doc) return false
      if (choice === 'save' && !(await save())) return false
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
    loading,
    saving,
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
