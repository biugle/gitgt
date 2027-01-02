import type { GitFile, GitStatus } from './ipc'
export function sameFiles(left: GitFile[], right: GitFile[]): boolean {
  if (left.length !== right.length) return false
  for (let i = 0; i < right.length; i++)
    if (
      left[i].path !== right[i].path ||
      left[i].status !== right[i].status ||
      left[i].originalPath !== right[i].originalPath
    )
      return false
  return true
}
/** Keep unchanged file arrays so a scheduled refresh does not rebuild every tree and selection. */
export function sameGitStatus(left: GitStatus | undefined, right: GitStatus): boolean {
  return Boolean(
    left &&
    left.isRepo === right.isRepo &&
    left.branch === right.branch &&
    left.head === right.head &&
    left.ahead === right.ahead &&
    left.behind === right.behind &&
    left.pendingMessage === right.pendingMessage &&
    left.error === right.error &&
    left.operation?.kind === right.operation?.kind &&
    left.operation?.label === right.operation?.label &&
    left.operation?.canSkip === right.operation?.canSkip &&
    sameFiles(left.staged, right.staged) &&
    sameFiles(left.changes, right.changes) &&
    sameFiles(left.untracked, right.untracked) &&
    sameFiles(left.conflicts, right.conflicts),
  )
}
