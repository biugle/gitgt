import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { useSettings } from '../store/settings'
import type { MenuItem } from '../components/ContextMenu'
import { editorApi, type EditorReason } from './editorApi'
import { editorReasonLabel } from './editorReasonLabel'
import { reportGitError } from './gitErrors'
import { errorCode } from './ipc'

import { useTabs } from '../store/tabs'
import { useGit } from '../store/git'

export function refreshEditedWorktree(root: string) {
  useTabs.getState().bump(root)
  void useGit.getState().refresh(root, true, false)
}

export const editorOpenEvent = 'gitgt:edit-worktree-file'
export type EditorRequest = { root: string; rel?: string }

/** Omitting the relative path requests the native, project-scoped file chooser. */
export function editWorktreeFile(root: string, rel?: string) {
  window.dispatchEvent(new CustomEvent<EditorRequest>(editorOpenEvent, { detail: { root, rel } }))
}

/** Only inspect the clicked menu target. For every revision, inspect the current on-disk file. */
export function useEditorMenu(
  root: string,
  rel: string | undefined,
  source: 'working' | 'staged' | 'history',
): MenuItem | undefined {
  const enabled = useSettings((state) => state.builtinTextEditor)
  const path = enabled ? rel : undefined
  const [result, setResult] = useState<{
    root: string
    path: string
    reason: EditorReason | null
  }>()
  useEffect(() => {
    setResult(undefined)
    if (!path) return
    const controller = new AbortController()
    const { signal } = controller
    void editorApi
      .inspect(root, path, signal)
      .then((reason) => {
        if (!signal.aborted) setResult({ root, path, reason })
      })
      .catch((error) => {
        if (!signal.aborted && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
    return () => controller.abort()
  }, [root, path])
  if (!enabled || !rel) return
  const reason = result?.root === root && result.path === path ? result.reason : undefined
  return {
    label: t(source === 'staged' ? '编辑工作区文件' : '打开编辑'),
    disabled: reason !== null,
    description: reason ? editorReasonLabel(reason) : undefined,
    onClick: () => editWorktreeFile(root, rel),
  }
}
