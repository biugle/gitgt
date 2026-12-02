import type { GitBranches } from './ipc'
/** Compare known display/ref fields without allocating two multi-megabyte JSON snapshots. */
export function sameGitBranches(left: GitBranches | undefined, right: GitBranches): boolean {
  if (
    !left ||
    left.current !== right.current ||
    left.detached !== right.detached ||
    left.branches.length !== right.branches.length
  )
    return false
  for (let index = 0; index < right.branches.length; index++) {
    const a = left.branches[index],
      b = right.branches[index]
    if (
      a.name !== b.name ||
      a.kind !== b.kind ||
      a.current !== b.current ||
      a.upstream !== b.upstream ||
      a.ahead !== b.ahead ||
      a.behind !== b.behind ||
      a.sha !== b.sha ||
      a.time !== b.time ||
      a.subject !== b.subject
    )
      return false
  }
  return true
}
