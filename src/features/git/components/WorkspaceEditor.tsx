import { useCallback, useEffect, useRef, useState } from 'react'
import { reserveEditor } from '../../editor/session'
import { editorApi, editorReason, type EditorDocument } from '../lib/editorApi'
import { editorReasonLabel } from '../lib/editorReasonLabel'
import { reportGitError } from '../lib/gitErrors'
import { errorCode } from '../lib/ipc'
import { editorOpenEvent, type EditorRequest } from '../lib/worktreeEditor'
import { useGit } from '../store/git'
import { useSettings } from '../store/settings'
import { useTabs } from '../store/tabs'
import { useUi } from '../store/ui'

type OpenEditor = {
  path: string
  initialDocument?: EditorDocument
  Dialog: typeof import('../../editor/EditorDialog').default
}

export function WorkspaceEditor({ root }: { root: string }) {
  const enabled = useSettings((state) => state.builtinTextEditor)
  const [editor, setEditor] = useState<OpenEditor>()
  const release = useRef<(() => void) | null>(null)
  const releaseSession = useCallback(() => {
    release.current?.()
    release.current = null
  }, [])
  useEffect(() => releaseSession, [releaseSession])
  const close = useCallback(() => {
    setEditor(undefined)
    releaseSession()
  }, [releaseSession])
  const saved = useCallback(() => {
    useTabs.getState().bump(root)
    void useGit.getState().refresh(root, true, false)
  }, [root])
  useEffect(() => {
    // Once mounted, the dialog owns the text. Don't retain the original after a reload.
    if (editor?.initialDocument) setEditor({ path: editor.path, Dialog: editor.Dialog })
    if (!enabled || editor) return
    let pending: AbortController | undefined
    let reserved: (() => void) | null = null
    const open = async (event: Event) => {
      const request = (event as CustomEvent<EditorRequest>).detail
      if (request.root !== root || pending || release.current) return
      pending = new AbortController()
      const { signal } = pending
      try {
        reserved = await reserveEditor()
        if (!reserved || signal.aborted) return
        const path = request.rel ?? (await editorApi.choose(root))
        if (!path || signal.aborted) return
        const initialDocument = await editorApi.open(root, path, signal)
        if (signal.aborted) return
        const { default: Dialog } = await import('../../editor/EditorDialog')
        if (signal.aborted) return
        release.current = reserved
        reserved = null
        setEditor({ path, Dialog, initialDocument })
      } catch (error) {
        if (signal.aborted || errorCode(error) === 'git.readCancelled') return
        const reason = editorReason(error)
        if (reason) useUi.getState().toast(editorReasonLabel(reason), 'warning')
        else reportGitError(error, root)
      } finally {
        reserved?.()
        reserved = null
        pending = undefined
      }
    }
    window.addEventListener(editorOpenEvent, open)
    return () => {
      window.removeEventListener(editorOpenEvent, open)
      pending?.abort()
      reserved?.()
      reserved = null
    }
  }, [root, enabled, editor])
  if (!editor) return null
  return (
    <editor.Dialog
      root={root}
      path={editor.path}
      initialDocument={editor.initialDocument}
      onClose={close}
      onSaved={saved}
    />
  )
}
