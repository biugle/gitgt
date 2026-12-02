import { expect, it } from 'vitest'
import { sameGitBranches } from './gitBranchesEqual'
import type { GitBranches } from './ipc'
it('reuses unchanged snapshots but detects tips, upstreams and ahead/behind changes', () => {
  const before: GitBranches = {
    current: 'main',
    detached: false,
    branches: [
      {
        name: 'main',
        kind: 'local',
        current: true,
        upstream: 'origin/main',
        sha: 'a',
        time: 1,
        subject: 'message',
        ahead: 0,
        behind: 2,
      },
    ],
  }
  expect(sameGitBranches(before, structuredClone(before))).toBe(true)
  for (const patch of [
    { sha: 'b' },
    { ahead: 1 },
    { behind: 1 },
    { upstream: 'upstream/main' },
    { subject: 'changed' },
    { current: false },
  ])
    expect(
      sameGitBranches(before, { ...before, branches: [{ ...before.branches[0], ...patch }] }),
    ).toBe(false)
})
