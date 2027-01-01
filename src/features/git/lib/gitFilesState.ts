import limits from './commitMessageLimits.json'
import type { FileViewMode } from '../../../shared/repository-views'
export type GitFilesNavigation = {
  message: string
  operationMessage?: string
  operationHooks?: { kind: import('./ipc').GitOperationKind; skipHooks: boolean }
  amend: boolean
  skipHooks: boolean
  signOff: boolean
  sign?: boolean
  push: boolean
  stagedMode?: FileViewMode
  changesMode?: FileViewMode
  search: string
  width: number
  upper: number
  chosenPath?: string
  chosenStaged?: boolean
  diffView?: import('../components/GitDiffPicker').DiffView
  stagedScroll?: number
  changesScroll?: number
  diffScroll?: number
  selection?: { staged: boolean; paths: string[]; anchor: string }
  conflictIntent?: string[]
}
/** Window-only draft and scalar navigation; no status, patch, file content or commit objects. */
export const gitFilesNavigation = new Map<string, GitFilesNavigation>()
export function navigationPathsFit(paths: string[]) {
  return paths.length <= 256 && paths.reduce((total, path) => total + path.length * 2, 0) <= 16384
}
export function saveGitFilesNavigation(root: string, value: GitFilesNavigation) {
  if (new TextEncoder().encode(value.message).length > limits.messageBytes) return
  gitFilesNavigation.delete(root)
  gitFilesNavigation.set(root, {
    ...value,
    operationMessage: value.operationMessage === value.message ? value.operationMessage : undefined,
    selection:
      value.selection && navigationPathsFit(value.selection.paths) ? value.selection : undefined,
    conflictIntent:
      value.conflictIntent && navigationPathsFit(value.conflictIntent)
        ? value.conflictIntent
        : undefined,
  })
  if (gitFilesNavigation.size > 64)
    gitFilesNavigation.delete(gitFilesNavigation.keys().next().value!)
}
export function forgetGitFiles(root: string) {
  gitFilesNavigation.delete(root)
}
