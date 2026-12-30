import type { GitStatus } from './ipc'

/** An interrupted operation is state, not a running command or a blanket repository lock. */
export function gitActionEnabled(
  action: string,
  status: GitStatus | undefined,
  busy: string | null,
  changed: boolean,
): boolean {
  if (action === 'command-history' || action === 'commit') return Boolean(status?.isRepo)
  if (!status?.isRepo || busy) return false
  switch (action) {
    case 'pull':
    case 'undo':
    case 'recover':
    case 'clear-branches':
      return !status.operation
    case 'continue':
      return Boolean(status.operation && !status.conflicts.length)
    case 'skip':
      return Boolean(status.operation?.canSkip)
    case 'abort':
      return Boolean(status.operation)
    case 'conflicts':
    case 'resolve-ours':
    case 'resolve-theirs':
    case 'resolve-both':
    case 'mark-resolved':
      return status.conflicts.length > 0
    case 'stash':
      return changed
    case 'branch':
    case 'tag':
    case 'rescue':
    case 'worktree':
    case 'reset':
    case 'reset-all':
      return Boolean(status.head)
    default:
      return true
  }
}
