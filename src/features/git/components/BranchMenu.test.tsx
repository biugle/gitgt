import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { BranchMenu, searchBranches, selectRecentBranches } from './BranchMenu'
import { GitWorkspace } from '../GitWorkspace'
import { useGit } from '../store/git'
import { api, type GitBranch } from '../lib/ipc'
import { gitGraphJumpTargets, gitGraphNavigation } from '../lib/gitGraphState'
import { applyLocale } from '../i18n'
vi.mock('./GitGraphView', () => ({ GitGraphView: () => <div>History</div> }))
const root = '/test/repository',
  initial = useGit.getState()
const branch = (
  name: string,
  kind: 'local' | 'remote' = 'local',
  current = false,
  time = 1,
): GitBranch => ({ name, kind, current, time, subject: '', sha: 'a'.repeat(40), upstream: '' })
let host: HTMLDivElement, renderer: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
  useGit.setState({
    branches: {
      [root]: {
        current: 'main',
        detached: false,
        branches: [
          branch('main', 'local', true),
          branch('feature/local'),
          branch('origin/main', 'remote'),
        ],
      },
    },
    statuses: {
      [root]: {
        isRepo: true,
        head: 'a'.repeat(40),
        branch: 'main',
        ahead: 0,
        behind: 0,
        conflicts: [],
        changes: [],
        staged: [],
        untracked: [],
        operation: null,
        pendingMessage: '',
        error: null,
      },
    },
    busy: null,
    loadBranches: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
    loadIdentity: vi.fn(async () => {}),
    loadPreferences: vi.fn(async () => {}),
    loadProjectPreferences: vi.fn(async () => {}),
  })
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useGit.setState(initial, true)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it('pins an old current branch and searches beyond the bounded recent group', () => {
  const all = [
    branch('main', 'local', true, 0),
    ...Array.from({ length: 40 }, (_, i) => branch(`feature/${i}`, 'local', false, i + 1)),
  ]
  expect(selectRecentBranches(all)).toHaveLength(10)
  expect(selectRecentBranches(all)[0].name).toBe('main')
  expect(searchBranches(all, 'feature/1').map((b) => b.name)).toContain('feature/1')
})
it('opens remote-only search, does not offer local creation and preserves click/context actions', async () => {
  const close = vi.fn(),
    pick = vi.fn(),
    action = vi.fn()
  await act(async () =>
    renderer.render(
      <BranchMenu
        root={root}
        remoteOnly
        onClose={close}
        onPick={pick}
        actions={() => [{ label: 'Copy branch', onClick: action }]}
      />,
    ),
  )
  expect(host.textContent).toContain('Remote branches')
  expect(host.textContent).not.toContain('feature/local')
  const item = host.querySelector<HTMLButtonElement>('button[title="origin/main"]')!
  await act(async () =>
    item.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 })),
  )
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[data-context-menu] button')!.click(),
  )
  expect(action).toHaveBeenCalledOnce()
  expect(close).not.toHaveBeenCalled()
  await act(async () => item.click())
  expect(pick).toHaveBeenCalledWith(expect.objectContaining({ name: 'origin/main' }))
  expect(close).toHaveBeenCalledOnce()
})
it('the workspace sidebar shows only local branches and routes bottom/all-branches/worktree entries correctly', async () => {
  const worktree = vi.fn()
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={worktree} onSettings={() => {}} />,
    ),
  )
  const sidebar = host.querySelector('aside')!
  expect(sidebar.textContent).toContain('feature/local')
  expect(sidebar.textContent).not.toContain('origin/main')
  expect(sidebar.querySelector('input')).toBeNull()
  const remote = [...sidebar.querySelectorAll('button')].find(
    (b) => b.textContent === 'All branches',
  )!
  await act(async () => remote.click())
  expect(host.querySelector('[role="dialog"]')?.textContent).toContain('origin/main')
  expect(host.querySelector('[role="dialog"]')?.textContent).toContain('feature/local')
  const trigger = host.querySelector<HTMLButtonElement>('[aria-label="Worktree"]')!
  await act(async () => trigger.click())
  expect(worktree).toHaveBeenCalledWith(trigger)
})

it('resolves abbreviated branch IDs, ignores stale replies and leaves history filters untouched', async () => {
  const previous = {
    scope: 'branch' as const,
    branch: 'main',
    returnBranch: 'main',
    remote: false,
    ascending: true,
    search: 'release',
    selected: '',
    offset: 200,
  }
  gitGraphNavigation.set(root, previous)
  let first!: (sha: string) => void, second!: (sha: string) => void
  const reads = [
    new Promise<string>((resolve) => {
      first = resolve
    }),
    new Promise<string>((resolve) => {
      second = resolve
    }),
  ]
  let count = 0
  const resolve = vi.spyOn(api, 'gitBranchTip').mockImplementation(() => reads[count++])
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const values = useGit.getState().branches[root]!
  useGit.setState({
    branches: {
      [root]: {
        ...values,
        branches: values.branches.map((branch) => ({ ...branch, sha: branch.sha.slice(0, 7) })),
      },
    },
  })
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const sidebar = host.querySelector('aside')!
  await act(async () =>
    [...sidebar.querySelectorAll('button')]
      .find((el) => el.textContent?.trim() === 'feature/local')!
      .click(),
  )
  await act(async () =>
    [...sidebar.querySelectorAll('button')]
      .find((el) => el.textContent?.trim() === 'main')!
      .click(),
  )
  await act(async () => second('b'.repeat(40)))
  await act(async () => first('a'.repeat(40)))
  expect(resolve.mock.calls[0].slice(0, 2)).toEqual([root, 'feature/local'])
  expect(gitGraphJumpTargets.get(root)).toBe('b'.repeat(40))
  expect(gitGraphNavigation.get(root)).toBe(previous)
  gitGraphJumpTargets.delete(root)
  gitGraphNavigation.delete(root)
})
