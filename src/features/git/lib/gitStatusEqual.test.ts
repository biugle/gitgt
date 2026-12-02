import { expect, it, vi, afterEach } from 'vitest'
import { sameGitStatus } from './gitStatusEqual'
import { api, type GitStatus } from './ipc'
import { useGit } from '../store/git'
import { useWorkspace } from '../store/workspace'
const root = '/test/status-equality'
const status = (): GitStatus => ({
  isRepo: true,
  branch: 'main',
  head: 'a'.repeat(40),
  ahead: 0,
  behind: 0,
  staged: [{ path: 'renamed.md', originalPath: 'old.md', status: 'R' }],
  changes: [{ path: 'a.ts', status: 'M' }],
  untracked: [{ path: 'new.txt', status: '?' }],
  conflicts: [{ path: 'conflict.ts', status: 'UU' }],
  operation: { kind: 'merge', label: 'Merge', canSkip: false },
  pendingMessage: 'Resolve',
  error: null,
})
afterEach(() => {
  useGit.getState().forget(root)
  vi.restoreAllMocks()
})
it('detects rename, conflict, operation and tracking changes without serializing file arrays', () => {
  const before = status()
  expect(sameGitStatus(before, structuredClone(before))).toBe(true)
  const updates: Partial<GitStatus>[] = [
    { staged: [{ ...before.staged[0], originalPath: 'another.md' }] },
    { changes: [{ ...before.changes[0], status: 'D' }] },
    { conflicts: [{ ...before.conflicts[0], status: 'DU' }] },
    { untracked: [] },
    { ahead: 1 },
    { behind: 2 },
    { head: 'b'.repeat(40) },
    { branch: '' },
    { pendingMessage: 'Other' },
    { error: 'failure' },
    { operation: null },
    { operation: { kind: 'rebase', label: 'Rebase', canSkip: true } },
  ]
  for (const update of updates) expect(sameGitStatus(before, { ...before, ...update })).toBe(false)
})
it('reuses an unchanged status snapshot and replaces it after a real mutation', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Repo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.getState().forget(root)
  const before = status()
  const read = vi.spyOn(api, 'gitStatus').mockResolvedValue(before)
  await useGit.getState().refresh(root, true)
  read.mockResolvedValue(structuredClone(before))
  await useGit.getState().refresh(root, true)
  expect(useGit.getState().statuses[root]).toBe(before)
  const after = { ...before, conflicts: [], staged: [{ path: 'conflict.ts', status: 'M' }] }
  read.mockResolvedValue(after)
  await useGit.getState().refresh(root, true)
  expect(useGit.getState().statuses[root]).toBe(after)
})
