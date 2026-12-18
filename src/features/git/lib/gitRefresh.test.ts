import { afterEach, expect, it, vi } from 'vitest'
import { api, type GitBranches, type GitStatus } from './ipc'
import { branchMutation, useGit } from '../store/git'
import { useTabs } from '../store/tabs'
import { useWorkspace } from '../store/workspace'
import { gitGraphJumpTargets, gitGraphFollowTargets } from './gitGraphState'
import { useUi } from '../store/ui'
const actualRefresh = useGit.getState().refresh
const actualLoadBranches = useGit.getState().loadBranches
const actualBump = useTabs.getState().bump
const root = '/test/ref-refresh'
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((finish) => {
    resolve = finish
  })
  return { promise, resolve }
}
afterEach(() => {
  useGit.getState().forget(root)
  useGit.getState().forget(`${root}/other`)
  const diffEpoch = { ...useTabs.getState().diffEpoch }
  delete diffEpoch[root]
  delete diffEpoch[`${root}/other`]
  useTabs.setState({ diffEpoch })
  vi.restoreAllMocks()
  // Zustand replaces its state object on updates, so restored spies may still be
  // present on the current snapshot. Explicitly restore methods used by this file.
  useGit.setState({ refresh: actualRefresh, loadBranches: actualLoadBranches })
  useTabs.setState({ bump: actualBump })
})

it('coalesces forced branch refreshes behind an older read and awaits the fresh snapshot', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.getState().forget(root)
  const old: GitBranches = { current: 'old', detached: false, branches: [] }
  const fresh: GitBranches = { ...old, current: 'main' }
  const pending = deferred<GitBranches>()
  const read = vi
    .spyOn(api, 'gitBranches')
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue(fresh)
  const original = useGit.getState().loadBranches(root, true)
  const forced = useGit.getState().loadBranches(root, true)
  const repeated = useGit.getState().loadBranches(root, true)
  pending.resolve(old)
  await Promise.all([original, forced, repeated])
  expect(read).toHaveBeenCalledTimes(2)
  expect(useGit.getState().branches[root]).toBe(fresh)
  expect(useGit.getState().branchesLoading[root]).toBeUndefined()
})

it('releasing another repository does not cancel or strand this repository branch read', async () => {
  const other = `${root}/other`
  useWorkspace.setState({
    roots: [root, other].map((id) => ({ id, name: 'Refresh', isGitRepo: true })),
    activeRootId: root,
  })
  useGit.getState().forget(root)
  const fresh: GitBranches = { current: 'main', detached: false, branches: [] }
  const pending = deferred<GitBranches>()
  vi.spyOn(api, 'gitBranches').mockReturnValueOnce(pending.promise)
  const read = useGit.getState().loadBranches(root, true)
  useGit.getState().forget(other)
  pending.resolve(fresh)
  await read
  expect(useGit.getState().branches[root]).toBe(fresh)
  expect(useGit.getState().branchesLoading[root]).toBeUndefined()
})

it('awaits the post-mutation status read when a forced refresh overlaps an older read', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.getState().forget(root)
  const old: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'a'.repeat(40),
    ahead: 0,
    behind: 0,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  const fresh = { ...old, head: 'b'.repeat(40) }
  const first = deferred<GitStatus>(),
    second = deferred<GitStatus>()
  const read = vi
    .spyOn(api, 'gitStatus')
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
  const original = useGit.getState().refresh(root, true)
  let finished = false
  const forced = useGit
    .getState()
    .refresh(root, true)
    .then(() => {
      finished = true
    })
  first.resolve(old)
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2))
  expect(finished).toBe(false)
  second.resolve(fresh)
  await Promise.all([original, forced])
  expect(useGit.getState().statuses[root]).toBe(fresh)
  expect(useGit.getState().loading[root]).toBeUndefined()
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
  expect(bump).not.toHaveBeenCalled()
  await useGit.getState().loadBranches(root, true)
  expect(bump).not.toHaveBeenCalled()
  read.mockResolvedValue({ ...state, branches: [{ ...state.branches[0], sha: 'b'.repeat(40) }] })
  await useGit.getState().loadBranches(root, true)
  expect(bump).toHaveBeenCalledTimes(1)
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
it('keeps the workspace interactive while an optional background fetch is pending', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, indexPending: {} })
  let finishFetch!: (value: string) => void
  const pendingFetch = new Promise<string>((resolve) => {
    finishFetch = resolve
  })
  vi.spyOn(api, 'gitFetch').mockReturnValue(pendingFetch)
  vi.spyOn(api, 'gitBranches').mockResolvedValue({ current: 'main', detached: false, branches: [] })
  vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)

  const fetch = useGit.getState().fetch(root, true)
  await vi.waitFor(() => expect(api.gitFetch).toHaveBeenCalledOnce())
  expect(useGit.getState().busy).toBeNull()
  finishFetch('')
  await fetch
  expect(useGit.getState().busy).toBeNull()
})
it('keeps explicit Fetch progress through ref refresh without rereading worktree status', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, indexPending: {} })
  let finishFetch!: (value: string) => void
  const pendingFetch = new Promise<string>((resolve) => {
    finishFetch = resolve
  })
  const branchesRead = deferred<void>()
  vi.spyOn(api, 'gitFetch').mockReturnValue(pendingFetch)
  const refresh = vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
  const loadBranches = vi
    .spyOn(useGit.getState(), 'loadBranches')
    .mockReturnValue(branchesRead.promise)

  const fetch = useGit.getState().fetch(root)
  await vi.waitFor(() => expect(api.gitFetch).toHaveBeenCalledOnce())
  expect(useGit.getState().busy).toBe('fetch')
  finishFetch('')
  await vi.waitFor(() => expect(loadBranches).toHaveBeenCalledWith(root, true))
  expect(refresh).not.toHaveBeenCalled()
  expect(useGit.getState().busy).toBe('fetch')
  branchesRead.resolve()
  await fetch
  expect(useGit.getState().busy).toBeNull()
})

it('refreshes Fetch history once after updated remote refs are loaded', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  const before: GitBranches = { current: 'main', detached: false, branches: [] }
  const after: GitBranches = {
    ...before,
    branches: [
      {
        name: 'origin/main',
        kind: 'remote',
        sha: 'b'.repeat(40),
        current: false,
        upstream: '',
        ahead: 0,
        behind: 0,
        time: 2,
        subject: 'remote update',
      },
    ],
  }
  useGit.setState({
    busy: null,
    indexPending: {},
    branches: { [root]: before },
    branchesAt: {},
    branchesLoading: {},
  })
  useTabs.setState({ diffEpoch: { [root]: 0 } })
  vi.spyOn(api, 'gitFetch').mockResolvedValue('')
  vi.spyOn(api, 'gitBranches').mockResolvedValue(after)
  const refresh = vi.spyOn(useGit.getState(), 'refresh')
  const bump = vi.spyOn(useTabs.getState(), 'bump')

  await useGit.getState().fetch(root)

  expect(refresh).not.toHaveBeenCalled()
  expect(useGit.getState().branches[root]).toBe(after)
  expect(bump).toHaveBeenCalledOnce()
  expect(bump).toHaveBeenCalledWith(root)
})

it('locates the refreshed HEAD after Pull even when status already contains it', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  const before: GitBranches = {
    current: 'main',
    detached: false,
    branches: [
      {
        name: 'main',
        kind: 'local',
        sha: 'a'.repeat(40),
        current: true,
        upstream: 'origin/main',
        ahead: 0,
        behind: 0,
        time: 1,
        subject: 'before pull',
      },
    ],
  }
  const after: GitBranches = {
    ...before,
    branches: [{ ...before.branches[0], sha: 'b'.repeat(40), time: 2, subject: 'after pull' }],
  }
  const status: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'b'.repeat(40),
    ahead: 0,
    behind: 0,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  useGit.setState({
    busy: null,
    indexPending: {},
    branches: { [root]: before },
    branchesAt: {},
    branchesLoading: {},
    statuses: { [root]: status },
    refresh: actualRefresh,
  })
  vi.spyOn(api, 'gitPull').mockResolvedValue('')
  const readStatus = vi.spyOn(api, 'gitStatus').mockResolvedValue(status)
  vi.spyOn(api, 'gitBranches').mockResolvedValue(after)
  useTabs.setState({ diffEpoch: { [root]: 0 } })
  const bump = vi.spyOn(useTabs.getState(), 'bump')
  const graphJump = vi.fn()
  window.addEventListener('git:graph-jump', graphJump)

  try {
    await useGit.getState().pull(root)
  } finally {
    window.removeEventListener('git:graph-jump', graphJump)
  }

  expect(readStatus).toHaveBeenCalledOnce()
  expect(api.gitBranches).toHaveBeenCalledOnce()
  expect(bump).not.toHaveBeenCalled()
  expect(useTabs.getState().diffEpoch[root]).toBe(0)
  expect(graphJump).toHaveBeenCalledOnce()
  expect(graphJump.mock.calls[0][0]).toMatchObject({
    detail: { root, sha: status.head, fresh: true },
  })
  expect(gitGraphJumpTargets.get(root)).toBe(status.head)
  expect(gitGraphFollowTargets.get(root)).toBe(status.head)
})
it('uses the final status when Pull overlaps an older in-flight refresh', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  const before: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'd'.repeat(40),
    ahead: 0,
    behind: 1,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  const after = { ...before, head: 'e'.repeat(40), behind: 0 }
  const branches: GitBranches = { current: 'main', detached: false, branches: [] }
  const first = deferred<GitStatus>()
  const readStatus = vi
    .spyOn(api, 'gitStatus')
    .mockReturnValueOnce(first.promise)
    .mockResolvedValue(after)
  useGit.setState({
    busy: null,
    indexPending: {},
    branches: { [root]: branches },
    branchesAt: {},
    branchesLoading: {},
    statuses: { [root]: before },
    refresh: actualRefresh,
  })
  useTabs.setState({ diffEpoch: { [root]: 0 } })
  const bump = vi.spyOn(useTabs.getState(), 'bump')
  vi.spyOn(api, 'gitBranches').mockResolvedValue(branches)
  vi.spyOn(api, 'gitPull').mockResolvedValue('')
  const graphJump = vi.fn()
  window.addEventListener('git:graph-jump', graphJump)

  const olderRefresh = useGit.getState().refresh(root, true)
  const pull = useGit.getState().pull(root)
  await vi.waitFor(() => expect(api.gitBranches).toHaveBeenCalledOnce())
  first.resolve(before)
  try {
    await Promise.all([olderRefresh, pull])
  } finally {
    window.removeEventListener('git:graph-jump', graphJump)
  }

  expect(readStatus).toHaveBeenCalledTimes(2)
  expect(useGit.getState().statuses[root]).toEqual(after)
  expect(gitGraphJumpTargets.get(root)).toBe(after.head)
  expect(graphJump).toHaveBeenCalledOnce()
  expect(graphJump.mock.calls[0][0]).toMatchObject({
    detail: { root, sha: after.head, fresh: true },
  })
  expect(bump).not.toHaveBeenCalled()
})
it('uses the same post-Pull location for a selected branch pull', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  const status: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'c'.repeat(40),
    ahead: 0,
    behind: 0,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  const branches: GitBranches = { current: 'main', detached: false, branches: [] }
  useGit.setState({
    busy: null,
    indexPending: {},
    branches: { [root]: branches },
    branchesAt: {},
    branchesLoading: {},
    statuses: { [root]: status },
    refresh: actualRefresh,
  })
  vi.spyOn(api, 'gitPullBranch').mockResolvedValue('')
  vi.spyOn(api, 'gitStatus').mockResolvedValue(status)
  vi.spyOn(api, 'gitBranches').mockResolvedValue(branches)

  await useGit.getState().pullBranch(root, { name: 'origin/main', kind: 'remote' })

  expect(api.gitPullBranch).toHaveBeenCalledOnce()
  expect(gitGraphJumpTargets.get(root)).toBe(status.head)
  expect(gitGraphFollowTargets.get(root)).toBe(status.head)
})
it.each([
  'commit',
  'undo-commit',
  'reset',
  'reset-all',
  'revert',
  'cherry-pick',
  'checkout',
  'checkout-as',
  'rebase',
  'merge',
  'continue',
  'git-flow',
])('routes %s through the same fresh locator when HEAD changes', async (action) => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  const before: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'a'.repeat(40),
    ahead: 0,
    behind: 0,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  const after = { ...before, head: 'b'.repeat(40) }
  const branches: GitBranches = { current: 'main', detached: false, branches: [] }
  useGit.setState({
    busy: null,
    indexPending: {},
    branches: { [root]: branches },
    branchesAt: {},
    branchesLoading: {},
    statuses: { [root]: before },
    refresh: actualRefresh,
    loadBranches: actualLoadBranches,
  })
  useTabs.setState({ diffEpoch: { [root]: 0 } })
  const readStatus = vi.spyOn(api, 'gitStatus').mockResolvedValue(after)
  const readBranches = vi.spyOn(api, 'gitBranches').mockResolvedValue(branches)
  const bump = vi.spyOn(useTabs.getState(), 'bump')
  const graphJump = vi.fn()
  window.addEventListener('git:graph-jump', graphJump)
  let completed = false
  try {
    completed = await branchMutation(root, action, async () => {}, true)
  } finally {
    window.removeEventListener('git:graph-jump', graphJump)
  }

  expect(completed).toBe(true)
  expect(readStatus).toHaveBeenCalledOnce()
  expect(readBranches).toHaveBeenCalledOnce()
  expect(graphJump).toHaveBeenCalledOnce()
  expect(graphJump.mock.calls[0][0]).toMatchObject({
    detail: { root, sha: after.head, fresh: true },
  })
  expect(gitGraphJumpTargets.get(root)).toBe(after.head)
  expect(gitGraphFollowTargets.get(root)).toBe(after.head)
  expect(bump).not.toHaveBeenCalled()
})
it('uses the same post-Pull location for the Pull dialog selection', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  const status: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'f'.repeat(40),
    ahead: 0,
    behind: 0,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  const branches: GitBranches = { current: 'main', detached: false, branches: [] }
  useGit.setState({
    busy: null,
    indexPending: {},
    branches: { [root]: branches },
    branchesAt: {},
    branchesLoading: {},
    statuses: { [root]: status },
    refresh: actualRefresh,
  })
  useTabs.setState({ diffEpoch: { [root]: 0 } })
  const bump = vi.spyOn(useTabs.getState(), 'bump')
  vi.spyOn(api, 'gitPullSelection').mockResolvedValue('')
  vi.spyOn(api, 'gitStatus').mockResolvedValue(status)
  vi.spyOn(api, 'gitBranches').mockResolvedValue(branches)
  const graphJump = vi.fn()
  window.addEventListener('git:graph-jump', graphJump)

  let completed = false
  try {
    completed = await useGit.getState().pullSelection(root, {
      remote: 'origin',
      expectedUrl: '/remote.git',
      remoteBranch: 'main',
      localBranch: 'main',
      expectedHead: 'a'.repeat(40),
      expectedLocalHead: 'a'.repeat(40),
      expectedCurrent: 'main',
    })
  } finally {
    window.removeEventListener('git:graph-jump', graphJump)
  }

  expect(completed).toBe(true)
  expect(api.gitPullSelection).toHaveBeenCalledWith(
    root,
    expect.objectContaining({ remoteBranch: 'main', identity: null }),
  )
  expect(gitGraphJumpTargets.get(root)).toBe(status.head)
  expect(gitGraphFollowTargets.get(root)).toBe(status.head)
  expect(graphJump).toHaveBeenCalledOnce()
  expect(graphJump.mock.calls[0][0]).toMatchObject({
    detail: { root, sha: status.head, fresh: true },
  })
  expect(bump).not.toHaveBeenCalled()
})
it('invalidates history when Pull moves HEAD to a commit already present in branch data', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh', isGitRepo: true }],
    activeRootId: root,
  })
  const before: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'a'.repeat(40),
    ahead: 0,
    behind: 1,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  const after = { ...before, head: 'b'.repeat(40), behind: 0 }
  const branches: GitBranches = {
    current: 'main',
    detached: false,
    branches: [
      {
        name: 'main',
        kind: 'local',
        sha: before.head,
        current: true,
        upstream: 'origin/main',
        ahead: 0,
        behind: 1,
        time: 1,
        subject: 'before pull',
      },
    ],
  }
  useGit.setState({
    busy: null,
    indexPending: {},
    branches: { [root]: branches },
    branchesAt: {},
    branchesLoading: {},
    statuses: { [root]: before },
    refresh: actualRefresh,
  })
  vi.spyOn(api, 'gitPull').mockResolvedValue('')
  vi.spyOn(api, 'gitStatus').mockResolvedValue(after)
  vi.spyOn(api, 'gitBranches').mockResolvedValue(branches)
  const bump = vi.spyOn(useTabs.getState(), 'bump')
  const graphJump = vi.fn()
  window.addEventListener('git:graph-jump', graphJump)

  try {
    await useGit.getState().pull(root)
  } finally {
    window.removeEventListener('git:graph-jump', graphJump)
  }

  expect(gitGraphJumpTargets.get(root)).toBe(after.head)
  expect(graphJump).toHaveBeenCalledOnce()
  expect(graphJump.mock.calls[0][0]).toMatchObject({
    detail: { root, sha: after.head, fresh: true },
  })
  expect(bump).not.toHaveBeenCalled()
})
it('uses one confirmed reset-and-return flow for Reset All and includes untracked files', async () => {
  useWorkspace.setState({
    roots: [{ id: root, name: 'Demo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, indexPending: {} })
  const preview = {
    branch: 'main',
    head: 'a'.repeat(40),
    target: 'b'.repeat(40),
    fingerprint: 'fresh',
  }
  vi.spyOn(api, 'gitReturnPreview').mockResolvedValue(preview)
  const reset = vi.spyOn(api, 'gitResetReturn').mockResolvedValue('')
  const oldReset = vi.spyOn(api, 'gitResetAll').mockResolvedValue(undefined)
  const confirm = vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
  vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
  vi.spyOn(useGit.getState(), 'loadBranches').mockResolvedValue(undefined)
  await useGit.getState().resetAll(root)
  expect(api.gitReturnPreview).toHaveBeenCalledWith(root, null)
  expect(confirm).toHaveBeenCalledOnce()
  expect(reset).toHaveBeenCalledWith(root, preview, true)
  expect(oldReset).not.toHaveBeenCalled()
})

it('cancels a Reset All preview after switching active tabs while both tabs stay open', async () => {
  const other = `${root}/other`
  useWorkspace.setState({
    roots: [root, other].map((id) => ({ id, name: 'Demo', isGitRepo: true })),
    activeRootId: root,
  })
  useGit.setState({ busy: null, indexPending: {} })
  const preview = {
    branch: 'main',
    head: 'a'.repeat(40),
    target: 'b'.repeat(40),
    fingerprint: 'fresh',
  }
  const pendingPreview = deferred<typeof preview>()
  vi.spyOn(api, 'gitReturnPreview').mockReturnValue(pendingPreview.promise)
  const reset = vi.spyOn(api, 'gitResetReturn').mockResolvedValue('')
  const confirm = vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)

  const operation = useGit.getState().resetAll(root)
  useWorkspace.getState().setActiveRoot(other)
  pendingPreview.resolve(preview)
  await operation

  expect(confirm).not.toHaveBeenCalled()
  expect(reset).not.toHaveBeenCalled()
  useWorkspace.setState({ roots: [], activeRootId: null })
})

it('does not start Reset All after its confirmation resolves for an inactive tab', async () => {
  const other = `${root}/other`
  useWorkspace.setState({
    roots: [root, other].map((id) => ({ id, name: 'Demo', isGitRepo: true })),
    activeRootId: root,
  })
  useGit.setState({ busy: null, indexPending: {} })
  const preview = {
    branch: 'main',
    head: 'a'.repeat(40),
    target: 'b'.repeat(40),
    fingerprint: 'fresh',
  }
  const pendingConfirmation = deferred<boolean>()
  vi.spyOn(api, 'gitReturnPreview').mockResolvedValue(preview)
  const reset = vi.spyOn(api, 'gitResetReturn').mockResolvedValue('')
  const confirm = vi.spyOn(useUi.getState(), 'confirm').mockReturnValue(pendingConfirmation.promise)

  const operation = useGit.getState().resetAll(root)
  await Promise.resolve()
  expect(confirm).toHaveBeenCalledOnce()
  useWorkspace.getState().setActiveRoot(other)
  pendingConfirmation.resolve(true)
  await operation

  expect(reset).not.toHaveBeenCalled()
  useWorkspace.setState({ roots: [], activeRootId: null })
})

it('does not reuse a pending Reset All preview after switching away and reopening the same tab', async () => {
  const other = `${root}/other`
  useWorkspace.setState({
    roots: [root, other].map((id) => ({ id, name: 'Demo', isGitRepo: true })),
    activeRootId: root,
  })
  useGit.setState({ busy: null, indexPending: {} })
  const pendingPreview = deferred<{
    branch: string
    head: string
    target: string
    fingerprint: string
  }>()
  vi.spyOn(api, 'gitReturnPreview').mockReturnValue(pendingPreview.promise)
  const reset = vi.spyOn(api, 'gitResetReturn').mockResolvedValue('')
  const confirm = vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)

  const operation = useGit.getState().resetAll(root)
  useWorkspace.getState().setActiveRoot(other)
  useWorkspace.getState().setActiveRoot(root)
  pendingPreview.resolve({
    branch: 'main',
    head: 'a'.repeat(40),
    target: 'b'.repeat(40),
    fingerprint: 'fresh',
  })
  await operation

  expect(confirm).not.toHaveBeenCalled()
  expect(reset).not.toHaveBeenCalled()
})

it('follows every current HEAD position change, including commits and detached switches', async () => {
  useWorkspace.setState({ roots: [{ id: root, name: 'Refresh', isGitRepo: true }] })
  useGit.setState({ refresh: actualRefresh })
  useGit.getState().forget(root)
  const status: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'a'.repeat(40),
    ahead: 0,
    behind: 0,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  const read = vi.spyOn(api, 'gitStatus').mockResolvedValue(status)
  await useGit.getState().refresh(root, true)
  expect(gitGraphJumpTargets.has(root)).toBe(false)
  read.mockResolvedValue({ ...status, head: 'b'.repeat(40) })
  await useGit.getState().refresh(root, true)
  expect(gitGraphJumpTargets.get(root)).toBe('b'.repeat(40))
  expect(gitGraphFollowTargets.get(root)).toBe('b'.repeat(40))
  read.mockResolvedValue({ ...status, branch: 'feature', head: 'c'.repeat(40) })
  await useGit.getState().refresh(root, true)
  expect(gitGraphFollowTargets.get(root)).toBe('c'.repeat(40))
  read.mockResolvedValue({ ...status, branch: '(detached)', head: 'd'.repeat(40) })
  await useGit.getState().refresh(root, true)
  expect(gitGraphJumpTargets.get(root)).toBe('d'.repeat(40))
  expect(useGit.getState().statuses[root].changes).toEqual([])
})
