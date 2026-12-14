type BranchRef = { name: string; kind: 'local' | 'remote' }

/** Keep reference order stable while bringing the current and other-worktree branches forward. */
export function orderBranchesForDisplay<T extends BranchRef>(
  branches: readonly T[],
  current: string,
  worktreeBranches: ReadonlySet<string> | null = null,
): T[] {
  const rank = (branch: T) =>
    branch.kind !== 'local'
      ? 3
      : branch.name === current
        ? 0
        : worktreeBranches?.has(branch.name)
          ? 1
          : 2

  return branches
    .map((branch, index) => ({ branch, index, rank: rank(branch) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ branch }) => branch)
}
