import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { BranchMenu } from './BranchMenu'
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
  vi.spyOn(api, 'gitBranchPage').mockImplementation(
    async (_root, _request, _cursor, _search, remoteOnly) => ({
      ...useGit.getState().branches[root]!,
      head: 'a'.repeat(40),
      remotes: [],
      hasMore: false,
      nextCursor: '',
      branches: useGit
        .getState()
        .branches[root]!.branches.filter((branch) => !remoteOnly || branch.kind === 'remote'),
    }),
  )
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([])
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useGit.setState(initial, true)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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

it('moves through branch search results with arrows and locates the active result with ArrowRight', async () => {
  const close = vi.fn(),
    locate = vi.fn()
  await act(async () =>
    renderer.render(
      <BranchMenu
        root={root}
        onClose={close}
        onPick={() => {}}
        onLocate={locate}
        actions={() => []}
      />,
    ),
  )
  await act(async () =>
    vi.waitFor(() =>
      expect(host.querySelector('[data-branch-ref="local:feature/local"]')).not.toBeNull(),
    ),
  )
  const input = host.querySelector<HTMLInputElement>('input')!
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
  )
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
  )
  expect(
    host.querySelector('[data-branch-ref="local:feature/local"]')?.getAttribute('data-active'),
  ).toBe('true')
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })),
  )
  expect(locate).toHaveBeenCalledWith(expect.objectContaining({ name: 'feature/local' }))
  expect(close).not.toHaveBeenCalled()
})

it('opens a branch context menu with Left, keeps vertical menu navigation, and closes with Right', async () => {
  const actions = vi.fn()
  await act(async () =>
    renderer.render(
      <BranchMenu
        root={root}
        onClose={() => {}}
        onPick={() => {}}
        actions={() => [
          { label: 'Copy branch', onClick: actions },
          { label: 'Rename branch', onClick: actions },
        ]}
      />,
    ),
  )
  await act(async () =>
    vi.waitFor(() => expect(host.querySelector('[data-branch-ref="local:main"]')).not.toBeNull()),
  )
  const search = host.querySelector<HTMLInputElement>('input')!
  search.setSelectionRange(0, 0)
  await act(async () =>
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })),
  )
  const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
  const first = document.activeElement as HTMLButtonElement
  expect(first.dataset.menuIndex).toBe('0')
  await act(async () =>
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
  )
  expect((document.activeElement as HTMLElement).dataset.menuIndex).toBe('1')
  await act(async () =>
    (document.activeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    ),
  )
  expect(document.querySelector('[data-context-menu]')).toBeNull()
  expect(host.querySelector('[role="dialog"]')).not.toBeNull()
  expect(document.activeElement).toBe(search)
  expect(menu.isConnected).toBe(false)
})

it('focuses and visibly marks the first action when Left opens a branch-row menu', async () => {
  const selected = vi.fn()
  await act(async () =>
    renderer.render(
      <BranchMenu
        root={root}
        onClose={() => {}}
        onPick={() => {}}
        actions={() => [
          { label: 'Jump to commit', onClick: selected },
          { label: 'Rename branch', onClick: vi.fn() },
        ]}
      />,
    ),
  )
  await act(async () =>
    vi.waitFor(() =>
      expect(host.querySelector('[data-branch-ref="local:feature/local"]')).not.toBeNull(),
    ),
  )
  const row = host.querySelector<HTMLButtonElement>('[data-branch-ref="local:feature/local"]')!
  row.focus()
  await act(async () =>
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })),
  )
  const first = document.querySelector<HTMLButtonElement>(
    '[data-context-menu] [data-menu-index="0"]',
  )!
  expect(document.activeElement).toBe(first)
  expect(first.textContent).toContain('Jump to commit')
  expect(first.className).toContain('focus:bg-hover')
  await act(async () =>
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
  )
  expect(selected).toHaveBeenCalledOnce()
  expect(document.querySelector('[data-context-menu]')).toBeNull()
})

it('orders the current branch first, worktree branches next, and marks occupied rows with the shared yellow icon', async () => {
  const refs = [
    branch('normal-a'),
    branch('used-a'),
    branch('main', 'local', true),
    branch('normal-b'),
    branch('origin/main', 'remote'),
  ]
  vi.spyOn(api, 'gitBranchPage').mockResolvedValue({
    head: 'a'.repeat(40),
    current: 'main',
    detached: false,
    remotes: [],
    branches: refs,
    hasMore: false,
    nextCursor: '',
  })
  const used = new Set(['used-a'])
  await act(async () =>
    renderer.render(
      <BranchMenu
        root={root}
        worktreeBranches={used}
        onClose={() => {}}
        onPick={() => {}}
        actions={() => []}
      />,
    ),
  )
  await act(async () =>
    vi.waitFor(() => expect(host.querySelector('[data-branch-ref="local:main"]')).not.toBeNull()),
  )
  expect(
    [...host.querySelectorAll<HTMLElement>('[data-branch-ref]')].map((row) =>
      row.getAttribute('data-branch-ref'),
    ),
  ).toEqual([
    'local:main',
    'local:used-a',
    'local:normal-a',
    'local:normal-b',
    'remote:origin/main',
  ])
  const usedRow = host.querySelector<HTMLElement>('[data-branch-ref="local:used-a"]')!
  expect(usedRow.querySelector('svg')?.getAttribute('class')).toContain('text-warning')
  expect(usedRow.title).toContain('used by worktree')
  const currentBranchName = host
    .querySelector<HTMLElement>('[data-branch-ref="local:main"]')!
    .querySelector('.text-sm.text-fg')
  expect(currentBranchName?.classList).toContain('text-fg')
  expect(currentBranchName?.classList).toContain('font-semibold')
})

it('dismisses from the backdrop, keeps inside clicks isolated and protects an active Git operation', async () => {
  const close = vi.fn()
  await act(async () =>
    renderer.render(
      <BranchMenu root={root} onClose={close} onPick={() => {}} actions={() => []} />,
    ),
  )
  const panel = host.querySelector<HTMLElement>('[role="dialog"]')!
  const backdrop = panel.parentElement!
  await act(async () => panel.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
  expect(close).not.toHaveBeenCalled()
  await act(async () => backdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
  expect(close).toHaveBeenCalledOnce()

  close.mockClear()
  await act(async () => useGit.setState({ busy: 'fetch' }))
  await act(async () => backdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
  expect(close).not.toHaveBeenCalled()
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
  const allBranches = [...sidebar.querySelectorAll('button')].find(
    (b) => b.textContent === 'All branches',
  )!
  await act(async () => allBranches.click())
  expect(host.querySelector('[role="dialog"]')?.textContent).toContain('origin/main')
  expect(host.querySelector('[role="dialog"]')?.textContent).toContain('feature/local')

  const localBranch = host.querySelector<HTMLButtonElement>(
    '[data-branch-ref="local:feature/local"]',
  )!
  await act(async () =>
    localBranch.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 }),
    ),
  )
  const localMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
  const localActions = [...localMenu.querySelectorAll<HTMLButtonElement>('button')].map(
    (button) => button.textContent,
  )
  expect(localActions).toContain('Pull')
  expect(localActions).not.toContain('Fetch')

  const remoteBranch = host.querySelector<HTMLButtonElement>(
    '[data-branch-ref="remote:origin/main"]',
  )!
  await act(async () => {
    remoteBranch.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    remoteBranch.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 }),
    )
  })
  const remoteMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
  const remoteActions = [...remoteMenu.querySelectorAll<HTMLButtonElement>('button')].map(
    (button) => button.textContent,
  )
  expect(remoteActions).toContain('Fetch')
  expect(remoteActions).not.toContain('Pull')

  const trigger = host.querySelector<HTMLButtonElement>('[aria-label="Worktree"]')!
  await act(async () => trigger.click())
  expect(worktree).toHaveBeenCalledWith(trigger)
})

it('marks branches checked out in another worktree in the sidebar without changing branch actions', async () => {
  vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([{ branch: 'feature/local' }])
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const branch = await vi.waitFor(() => {
    const row = host.querySelector<HTMLElement>('[data-branch-ref="local:feature/local"]')
    expect(row).not.toBeNull()
    return row!
  })
  expect(branch.querySelector('svg')?.getAttribute('class')).toContain('text-warning')
  expect(branch.title).toContain('used by worktree')
  expect(branch.tagName).toBe('BUTTON')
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

it('does not read ahead without scrolling and never transfers an evicted highlight to another ref', async () => {
  const pick = vi.fn()
  vi.mocked(api.gitBranchPage).mockImplementation(async (_root, _token, cursor) => {
    const page = cursor ? Number(cursor) : 0
    return {
      head: 'a'.repeat(40),
      current: '',
      detached: false,
      remotes: [],
      branches: Array.from({ length: 100 }, (_, at) => branch(`branch-${page * 100 + at}`)),
      hasMore: page < 4,
      nextCursor: String(page + 1),
    }
  })
  await act(async () =>
    renderer.render(<BranchMenu root={root} onClose={() => {}} onPick={pick} actions={() => []} />),
  )
  expect(api.gitBranchPage).toHaveBeenCalledOnce()
  const first = host.querySelector<HTMLButtonElement>('button[title="branch-0"]')!
  await act(async () => first.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
  const list = host.querySelector<HTMLDivElement>('[role="list"]')!
  Object.defineProperties(list, {
    clientHeight: { value: 300 },
    scrollHeight: {
      get: () => Number((list.firstElementChild as HTMLElement).style.height.replace('px', '')),
    },
  })
  for (let index = 0; index < 3; index++) {
    await act(async () => {
      list.scrollTop = list.scrollHeight - 300
      list.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
  }
  expect(api.gitBranchPage).toHaveBeenCalledTimes(4)
  expect(host.querySelector('[data-active="true"]')).toBeNull()
  const input = host.querySelector<HTMLInputElement>('input')!
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
  )
  expect(pick).not.toHaveBeenCalled()
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
  )
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
  )
  expect(pick).toHaveBeenCalledWith(expect.objectContaining({ name: 'branch-100' }), true)
})

it('marks Enter on a focused branch row as a keyboard checkout', async () => {
  const pick = vi.fn()
  await act(async () =>
    renderer.render(<BranchMenu root={root} onClose={() => {}} onPick={pick} actions={() => []} />),
  )
  const item = host.querySelector<HTMLButtonElement>('button[title="feature/local"]')!
  await act(async () => {
    item.focus()
    item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  expect(pick).toHaveBeenCalledWith(expect.objectContaining({ name: 'feature/local' }), true)
})
