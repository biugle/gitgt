import { afterEach, expect, it, vi } from 'vitest'
import { api, type GitBranches } from './ipc'
import { useGit } from '../store/git'
import { useTabs } from '../store/tabs'
import { useWorkspace } from '../store/workspace'
const root = '/test/ref-refresh'
afterEach(() => {
  useGit.getState().forget(root)
  vi.restoreAllMocks()
})
it('invalidates history only when actual branch tips or tracking counts change', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ branches: {}, branchesAt: {}, branchesLoading: {} })
  const state: GitBranches = {
    current: 'main',
    detached: false,
    branches: [
      {
        name: 'origin/main',
        kind: 'remote',
        sha: 'a'.repeat(40),
        current: false,
        upstream: '',
        time: 0,
        subject: '',
      },
    ],
  }
  const read = vi.spyOn(api, 'gitBranches').mockResolvedValue(state)
  const bump = vi.spyOn(useTabs.getState(), 'bump')
  await useGit.getState().loadBranches(root, true)
  expect(bump).toHaveBeenCalledTimes(1)
  await useGit.getState().loadBranches(root, true)
  expect(bump).toHaveBeenCalledTimes(1)
  read.mockResolvedValue({ ...state, branches: [{ ...state.branches[0], sha: 'b'.repeat(40) }] })
  await useGit.getState().loadBranches(root, true)
  expect(bump).toHaveBeenCalledTimes(2)
  expect(useGit.getState().branches[root]?.branches[0].sha).toBe('b'.repeat(40))
})

it('does not revive an abandoned snapshot after switching away and immediately reopening the same repository', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.getState().forget(root)
  let finishOld!: (value: GitBranches) => void
  const old = new Promise<GitBranches>((resolve) => {
    finishOld = resolve
  })
  const fresh: GitBranches = { current: 'main', detached: false, branches: [] }
  vi.spyOn(api, 'gitBranches').mockReturnValueOnce(old).mockResolvedValueOnce(fresh)
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const abandoned = useGit.getState().loadBranches(root, true)
  useGit.getState().forget(root)
  expect(cancel).toHaveBeenCalledWith(expect.stringContaining('resident:branches:'))
  await useGit.getState().loadBranches(root, true)
  expect(useGit.getState().branches[root]).toBe(fresh)
  finishOld({ ...fresh, current: 'stale' })
  await abandoned
  expect(useGit.getState().branches[root]).toBe(fresh)
})

it('reloads history after background fetch even when only tag metadata changed', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  const branches: GitBranches = { current: 'main', detached: false, branches: [] }
  useGit.setState({
    busy: null,
    indexPending: {},
    branches: { [root]: branches },
    branchesAt: {},
    branchesLoading: {},
  })
  useTabs.setState({ diffEpoch: { [root]: 0 } })
  vi.spyOn(api, 'gitFetch').mockResolvedValue('')
  vi.spyOn(api, 'gitBranches').mockResolvedValue(branches)
  vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
  const bump = vi.spyOn(useTabs.getState(), 'bump')
  await useGit.getState().fetch(root, true)
  expect(bump).toHaveBeenCalledTimes(1)
  expect(bump).toHaveBeenCalledWith(root)
  expect(useGit.getState().branches[root]).toBe(branches)
  expect(useGit.getState().busy).toBeNull()
})
