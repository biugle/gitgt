import { forgetGitGraph, gitGraphJumpTargets } from './lib/gitGraphState'
import { gitOperationLabel } from './lib/gitOperationLabel'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as gitErrors from './lib/gitErrors'
import * as logApi from '../../lib/error-log-api'
import { forgetRepositoryNavigation, GitWorkspace } from './GitWorkspace'
import { currentMascotProject } from '../ai/mascot-project'
import { AI_LOCATE_EVENT } from '../ai/entry'
import { GitHistoryDialogs } from './components/GitHistoryDialogs'
import { api } from './lib/ipc'
import { useGit } from './store/git'
import { useWorkspace } from './store/workspace'
import { useUi } from './store/ui'
import { useSettings } from './store/settings'
import { useTabs } from './store/tabs'
import { t } from './i18n'
import type { GitActions } from './lib/ipc'
import { gitActionOperationEvent } from './lib/gitActionTriggers'
vi.mock('./components/GitTagsDialog', () => ({
  GitTagsDialog: ({ browse }: { browse: boolean }) => (
    <div data-tags-mode={browse ? 'browse' : 'manage'} />
  ),
}))
vi.mock('./components/GitTagSyncDialog', () => ({
  default: ({ root }: { root: string }) => <div data-tag-sync-dialog={root} />,
}))
vi.mock('./components/GitCleanupDialog', () => ({
  default: ({ kind }: { kind: string }) => <div data-cleanup-kind={kind} />,
}))
vi.mock('./components/GitGraphView', () => ({
  GitGraphView: () => <div data-git-graph-view="true" />,
}))
vi.mock('./components/GitFilesPage', () => ({
  GitFilesPage: () => <div data-git-files-view="true" />,
}))
const nativeEvents = vi.hoisted(() => new Map<string, (message: { payload: string }) => void>())
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (name: string, callback: (message: { payload: string }) => void) => {
    nativeEvents.set(name, callback)
    return () => nativeEvents.delete(name)
  },
}))
let host: HTMLDivElement, renderer: Root
const root = '/test/interaction',
  head = 'a'.repeat(40)
it('hides worktree creation on linked projects while keeping normal repository tools', async () => {
  await act(async () =>
    renderer.render(
      <GitWorkspace
        root={root}
        name="Worktree"
        isWorktree
        onWorktree={() => {}}
        onSettings={() => {}}
      />,
    ),
  )
  expect(host.querySelector('[data-git-action="worktree"]')).toBeNull()
  expect(host.querySelector('[data-git-action="branch"]')).not.toBeNull()
})
it('opens the shared project list from the footer path and keeps the full path available', async () => {
  const openRepositories = vi.fn()
  await act(async () =>
    renderer.render(
      <GitWorkspace
        root={root}
        name="Demo"
        onWorktree={() => {}}
        onSettings={() => {}}
        onOpenRepositoryList={openRepositories}
      />,
    ),
  )
  const path = host.querySelector<HTMLButtonElement>('[data-project-path]')!
  expect(path.textContent).toBe(root)
  expect(path.title).toBe(root)
  expect(path.dataset.tip).toBe(root)
  await act(async () => path.click())
  expect(openRepositories).toHaveBeenCalledOnce()
})

it.each(['main', 'feature/' + 'long-branch-'.repeat(12), '修复/需要完整展示的分支名称'])(
  'keeps the complete footer branch available for %s',
  async (branch) => {
    const status = useGit.getState().statuses[root]!
    useGit.setState({ statuses: { [root]: { ...status, branch } } })
    await act(async () =>
      renderer.render(
        <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
      ),
    )
    const picker = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('branch.searchPlaceholder')}"]`,
    )!
    expect(picker.textContent).toBe(branch)
    expect(picker.dataset.tip).toBe(branch)
  },
)

it.each([false, true])(
  'shows shared footer editor actions only when enabled=%s',
  async (enabled) => {
    const prior = useSettings.getState().builtinTextEditor
    useSettings.setState({ builtinTextEditor: enabled })
    try {
      await act(async () =>
        renderer.render(
          <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
        ),
      )
      const actions = () => [
        ...host.querySelectorAll<HTMLButtonElement>('[data-manual-compare],[data-edit-file]'),
      ]
      expect(actions()).toHaveLength(enabled ? 2 : 0)
      await act(async () => useSettings.setState({ builtinTextEditor: true }))
      const [compare, edit] = actions()
      expect(compare.previousElementSibling?.getAttribute('aria-label')).toBe(t('git.stashes'))
      expect(compare.getAttribute('aria-label')).toBe(t('手动文本对比'))
      expect(edit.getAttribute('aria-label')).toBe(t('编辑文件'))
      for (const button of [compare, edit]) {
        expect(button.textContent).toBe('')
        expect(button.querySelector('svg')).not.toBeNull()
        expect(button.dataset.tip).toBe(button.getAttribute('aria-label'))
      }
      await act(async () => useGit.setState({ busy: 'fetch' }))
      expect(compare.disabled).toBe(false)
      expect(edit.disabled).toBe(false)
      await act(async () => useSettings.setState({ builtinTextEditor: false }))
      expect(actions()).toHaveLength(0)
    } finally {
      await act(async () => useSettings.setState({ builtinTextEditor: prior }))
    }
  },
)
it.each(['commit', 'head', 'ai', 'blame'])(
  'restores the page reached via %s after releasing the repository view',
  async (entry) => {
    forgetRepositoryNavigation(root)
    if (entry === 'head') {
      const branches = useGit.getState().branches[root]!
      useGit.setState({ branches: { [root]: { ...branches, detached: true } } })
    }
    const show = () =>
      act(async () =>
        renderer.render(
          <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
        ),
      )
    const files = entry === 'ai'
    const active = () =>
      host.querySelector(files ? '[data-git-files-view]' : '[data-git-graph-view]')
    try {
      await show()
      await act(async () =>
        window.dispatchEvent(
          new CustomEvent('gitgt:git-action', { detail: files ? 'history' : 'files' }),
        ),
      )
      const jump = (target: string) => {
        if (files) window.dispatchEvent(new CustomEvent(AI_LOCATE_EVENT, { detail: target }))
        else if (entry === 'blame') useTabs.getState().openGitGraph(target)
        else if (entry === 'head' && target === root)
          host.querySelector<HTMLButtonElement>(`button[title="HEAD ${head}"]`)!.click()
        else
          window.dispatchEvent(
            new CustomEvent('git:graph-jump', { detail: { root: target, sha: head } }),
          )
      }
      await act(async () => jump('/other'))
      expect(active()).toBeNull()
      expect(useUi.getState().activityView).toBe(files ? 'history' : 'git')
      await act(async () => jump(root))
      expect(active()).not.toBeNull()
      await act(async () => renderer.render(null))
      await show()
      expect(active()).not.toBeNull()
      expect(useUi.getState().activityView).toBe(files ? 'git' : 'history')
    } finally {
      forgetRepositoryNavigation(root)
      forgetGitGraph(root)
    }
  },
)
it('switches from files to history for a repository-scoped commit location request', async () => {
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const actionsSelector = `button[aria-label="${t('git.actions.title')}"]`
  expect(host.querySelectorAll(actionsSelector)).toHaveLength(1)
  await act(async () =>
    window.dispatchEvent(new CustomEvent('gitgt:git-action', { detail: 'files' })),
  )
  expect(host.querySelectorAll(actionsSelector)).toHaveLength(1)
  expect(host.querySelector('[data-git-files-view="true"]')).not.toBeNull()
  await act(async () =>
    window.dispatchEvent(
      new CustomEvent('git:graph-jump', { detail: { root, sha: 'b'.repeat(40), fresh: true } }),
    ),
  )
  expect(host.querySelectorAll(actionsSelector)).toHaveLength(1)
  expect(host.querySelector('[data-git-files-view="true"]')).toBeNull()
  expect(host.querySelector('[data-git-graph-view="true"]')).not.toBeNull()
})
it('keeps update preparation busy while a completed Git operation is being matched to Actions', async () => {
  let resolveActions!: (actions: GitActions) => void
  const actions = new Promise<GitActions>((resolve) => (resolveActions = resolve))
  vi.spyOn(api, 'gitActions').mockReturnValue(actions)
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  await act(async () =>
    window.dispatchEvent(
      new CustomEvent(gitActionOperationEvent, {
        detail: { id: 'operation-1', root, condition: 'COMMIT', branches: ['main'] },
      }),
    ),
  )
  expect(useGit.getState().pendingActionTriggers).toBe(1)

  await act(async () => {
    resolveActions({ revision: 'test', actions: [], showOutput: false })
    await actions
  })
  await vi.waitFor(() => expect(useGit.getState().pendingActionTriggers).toBe(0))
})
it('passes the selected historical/index file to the native application chooser without changing Git', async () => {
  const open = vi.spyOn(api, 'gitOpenWith').mockResolvedValue(undefined)
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  await act(async () =>
    window.dispatchEvent(
      new CustomEvent('gitgt:file-tool', {
        detail: {
          root,
          rel: 'folder/file.txt',
          revision: head,
          staged: false,
          action: 'open-with',
        },
      }),
    ),
  )
  expect(open).toHaveBeenCalledWith(
    root,
    'folder/file.txt',
    head,
    false,
    expect.stringContaining('file-tool:'),
    expect.any(String),
  )
  expect(api.gitCheckout).not.toHaveBeenCalled()
})
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
  useWorkspace.setState({
    roots: [{ id: root, name: 'Repo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({
    busy: null,
    projectPreferences: {
      [root]: { ...useGit.getState().preferences, backgroundFetch: false, fetchAllRemotes: false },
    },
    pendingActionTriggers: 0,
    pendingActionPrompts: 0,
    statuses: {
      [root]: {
        isRepo: true,
        branch: 'main',
        head,
        ahead: 0,
        behind: 0,
        staged: [],
        changes: [],
        untracked: [],
        conflicts: [],
        operation: null,
        pendingMessage: '',
        error: null,
      },
    },
    branches: {
      [root]: {
        current: 'main',
        detached: false,
        branches: [
          {
            name: 'main',
            kind: 'local',
            current: true,
            upstream: '',
            sha: head,
            time: 1,
            subject: 'tip',
          },
          {
            name: 'feature',
            kind: 'local',
            current: false,
            upstream: 'origin/feature',
            sha: head,
            time: 1,
            subject: 'tip',
          },
        ],
      },
    },
    identities: {
      [root]: {
        effective: { name: 'User', email: 'user@example.test' },
        global: { name: 'User', email: 'user@example.test' },
        useGlobal: true,
      },
    },
  })
  useSettings.setState({ gitAutoRefresh: false, gitRefreshIntervalSeconds: 5 })
  for (const method of [
    'refresh',
    'loadBranches',
    'loadIdentity',
    'loadPreferences',
    'loadProjectPreferences',
  ] as const)
    vi.spyOn(useGit.getState(), method).mockResolvedValue(undefined)
  vi.spyOn(api, 'gitActions').mockResolvedValue({
    revision: 'test',
    actions: [],
    showOutput: false,
  })
  vi.spyOn(api, 'gitBranchTip').mockResolvedValue(head)
  vi.spyOn(api, 'gitBranchPage').mockImplementation(async () => ({
    ...useGit.getState().branches[root]!,
    head,
    remotes: [{ name: 'origin', url: 'https://example.invalid/demo.git' }],
    hasMore: false,
    nextCursor: '',
    branches: [
      ...useGit.getState().branches[root]!.branches,
      {
        name: 'origin/main',
        kind: 'remote',
        current: false,
        upstream: '',
        sha: head,
        time: 1,
        subject: 'remote tip',
      },
    ],
  }))
  vi.spyOn(api, 'gitCheckout').mockResolvedValue('')
  vi.spyOn(api, 'gitHistoryAction').mockResolvedValue('')
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useUi.getState().clearTransient()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it('locates a sidebar local branch on click and checks it out directly on double-click', async () => {
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const branch = host.querySelector<HTMLButtonElement>('button[title="feature"]')!
  await act(async () => branch.click())
  expect(api.gitCheckout).not.toHaveBeenCalled()
  await act(async () => branch.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
  expect(api.gitCheckout).toHaveBeenCalledWith(root, 'feature', 'local')
  expect(api.gitCheckout).toHaveBeenCalledOnce()
  expect(useUi.getState().confirmReq).toBeNull()
})
const trackingPage = {
  upstream: 'origin/feature',
  snapshot: 'at-open',
  commits: [{ sha: 'd'.repeat(40), author: 'Author', time: 10, subject: 'Only on this side' }],
  hasMore: false,
}
function trackingButton(direction: 'ahead' | 'behind') {
  return host.querySelector<HTMLButtonElement>(`button[data-tracking="${direction}"]`)!
}
const trackingMenu = () => document.querySelector<HTMLElement>('[data-context-menu]')
async function mountTrackingBranch() {
  vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([])
  const data = useGit.getState().branches[root]!
  useGit.setState({
    branches: {
      [root]: {
        ...data,
        branches: data.branches.map((b) => (b.current ? b : { ...b, ahead: 2, behind: 1 })),
      },
    },
  })
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
}
it('delays a sidebar hover, keeps the menu interactive and releases it on leave without stealing focus', async () => {
  const read = vi.spyOn(api, 'gitTrackingCommits').mockResolvedValue(trackingPage)
  await mountTrackingBranch()
  vi.useFakeTimers()
  const source = host.querySelector<HTMLButtonElement>('button[title="feature"]')!
  const trigger = trackingButton('ahead')
  source.focus()
  const point = (node: Element, enter: boolean) =>
    node.dispatchEvent(new MouseEvent(enter ? 'mouseover' : 'mouseout', { bubbles: true }))
  await act(async () => {
    point(trigger, true)
    vi.advanceTimersByTime(50)
    point(trigger, false)
    vi.advanceTimersByTime(500)
  })
  expect(read).not.toHaveBeenCalled()
  await act(async () => {
    point(trigger, true)
    vi.advanceTimersByTime(350)
  })
  expect(read).toHaveBeenCalledTimes(1)
  expect(document.activeElement).toBe(source)
  const menu = trackingMenu()!
  expect(menu.textContent).toContain(trackingPage.commits[0].subject)
  await act(async () => {
    point(trigger, false)
    vi.advanceTimersByTime(60)
    point(menu, true)
    vi.advanceTimersByTime(500)
  })
  expect(trackingMenu()).toBe(menu)
  await act(async () => {
    point(menu, false)
    vi.advanceTimersByTime(500)
  })
  expect(trackingMenu()).toBeNull()
  expect(api.gitCheckout).not.toHaveBeenCalled()
  expect(api.gitBranchTip).not.toHaveBeenCalled()
})
it.each(['ahead', 'behind'] as const)(
  'previews %s only on demand and jumps to the chosen commit without checkout',
  async (direction) => {
    const read = vi.spyOn(api, 'gitTrackingCommits').mockResolvedValue(trackingPage)
    await mountTrackingBranch()
    expect(read).not.toHaveBeenCalled()
    const trigger = trackingButton(direction)
    await act(async () => trigger.click())
    expect(read).toHaveBeenCalledWith(root, expect.any(String), 'feature', direction, 0, '')
    expect(trackingMenu()?.getAttribute('aria-label')).toBe(
      t('git.tracking.exclusive', {
        source: direction === 'ahead' ? 'feature' : 'origin/feature',
        target: direction === 'ahead' ? 'origin/feature' : 'feature',
      }),
    )
    expect(trackingMenu()?.textContent).toContain('Only on this side')
    const locate = vi.fn()
    window.addEventListener('git:graph-jump', locate)
    try {
      await act(async () => trackingMenu()!.querySelector('button')!.click())
      expect(locate).toHaveBeenCalledWith(
        expect.objectContaining({
          detail: expect.objectContaining({ root, sha: trackingPage.commits[0].sha }),
        }),
      )
      expect(trackingMenu()).toBeNull()
      expect(api.gitCheckout).not.toHaveBeenCalled()
      expect(api.gitBranchTip).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('git:graph-jump', locate)
      forgetGitGraph(root)
    }
  },
)
it('keeps the chosen tracking commit when a previous branch lookup finishes late', async () => {
  let finish!: (sha: string) => void
  vi.mocked(api.gitBranchTip).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  vi.spyOn(api, 'gitTrackingCommits').mockResolvedValue(trackingPage)
  await mountTrackingBranch()
  try {
    await act(async () => host.querySelector<HTMLButtonElement>('button[title="feature"]')!.click())
    await act(async () => trackingButton('behind').click())
    await act(async () => trackingMenu()!.querySelector('button')!.click())
    expect(api.gitCancelRead).toHaveBeenCalledWith(vi.mocked(api.gitBranchTip).mock.calls[0][2])
    await act(async () => finish(head))
    expect(gitGraphJumpTargets.get(root)).toBe(trackingPage.commits[0].sha)
  } finally {
    forgetGitGraph(root)
  }
})
it('pins tracking pages to the opening snapshot and retries stale results from the beginning', async () => {
  const read = vi
    .spyOn(api, 'gitTrackingCommits')
    .mockResolvedValueOnce({ ...trackingPage, hasMore: true })
    .mockRejectedValueOnce('Reference moved')
    .mockResolvedValueOnce(trackingPage)
  await mountTrackingBranch()
  await act(async () => trackingButton('ahead').click())
  await act(async () => trackingMenu()!.querySelectorAll('button')[1].click())
  expect(read.mock.calls[1].slice(4)).toEqual([1, trackingPage.snapshot])
  expect(trackingMenu()?.textContent).toContain('Reference moved')
  expect(trackingMenu()?.textContent).not.toContain('Only on this side')
  await act(async () => trackingMenu()!.querySelector('button')!.click())
  expect(read.mock.calls[2].slice(4)).toEqual([0, ''])
  expect(trackingMenu()?.textContent).toContain('Only on this side')
  await act(async () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    ),
  )
  expect(document.activeElement).toBe(trackingButton('ahead'))
  expect(trackingMenu()).toBeNull()
})
it('cancels abandoned tracking reads and ignores late pages', async () => {
  let finish!: (page: typeof trackingPage) => void
  const read = vi
    .spyOn(api, 'gitTrackingCommits')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValueOnce({ ...trackingPage, commits: [] })
  await mountTrackingBranch()
  await act(async () => trackingButton('ahead').click())
  await act(async () => trackingButton('behind').click())
  expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[0][1])
  await act(async () => finish(trackingPage))
  expect(trackingMenu()?.textContent).toContain(t('git.graph.empty'))
  expect(trackingMenu()?.textContent).not.toContain('Only on this side')
})
it('checks out a sidebar local branch directly from its context menu', async () => {
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const branch = host.querySelector<HTMLButtonElement>('aside button[title="feature"]')!
  await act(async () => branch.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
  const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
  expect(menu.textContent).toContain('Delete branch')
  expect(menu.textContent).not.toContain('Delete other local branches')
  const checkout = Array.from(menu.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) => button.textContent === 'Check out',
  )!
  await act(async () => checkout.click())
  expect(api.gitCheckout).toHaveBeenCalledWith(root, 'feature', 'local')
  expect(api.gitCheckout).toHaveBeenCalledOnce()
  expect(useUi.getState().confirmReq).toBeNull()
})
it('opens a sidebar branch menu with Left and dismisses it with Right after vertical navigation', async () => {
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const branch = host.querySelector<HTMLButtonElement>('aside button[title="feature"]')!
  branch.focus()
  await act(async () =>
    branch.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })),
  )
  const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
  const first = document.activeElement as HTMLButtonElement
  expect(menu.contains(first)).toBe(true)
  await act(async () =>
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
  )
  expect(menu.contains(document.activeElement)).toBe(true)
  await act(async () =>
    (document.activeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    ),
  )
  expect(document.querySelector('[data-context-menu]')).toBeNull()
  expect(document.activeElement).toBe(branch)
})
it('offers safe Pull after Jump to and colors branch operations by meaning', async () => {
  const pullBranch = vi.spyOn(api, 'gitPullBranch').mockResolvedValue('')
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const branch = host.querySelector<HTMLButtonElement>('aside button[title="feature"]')!
  await act(async () => branch.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
  const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
  const actions = [...menu.querySelectorAll<HTMLButtonElement>('button')]
  expect(actions.slice(0, 2).map((button) => button.textContent?.trim())).toEqual([
    'Jump to commit',
    'Pull',
  ])
  expect(menu.textContent).not.toContain('Fetch')
  const pull = actions[1]
  expect(pull.disabled).toBe(false)
  expect(pull.dataset.menuTone).toBe('accent')
  expect(
    actions.find((button) => button.textContent === 'Merge into current branch')?.dataset.menuTone,
  ).toBe('accent')
  expect(
    actions.find((button) => button.textContent === 'Rebase current branch onto this')?.dataset
      .menuTone,
  ).toBe('accent')
  await act(async () => pull.click())
  expect(pullBranch).toHaveBeenCalledWith(root, { name: 'feature', kind: 'local' })
})
it.each(['feature', 'origin/main'])('keeps picker checkout confirmation for %s', async (name) => {
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const trigger = Array.from(host.querySelectorAll<HTMLButtonElement>('aside button')).find(
    (button) => button.textContent === 'All branches',
  )!
  const pick = async () => {
    await act(async () => trigger.click())
    const branch = Array.from(
      host.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ).find((button) => button.title.startsWith(name))!
    await act(async () => branch.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
  }
  await pick()
  expect(api.gitCheckout).not.toHaveBeenCalled()
  expect(useUi.getState().confirmReq?.message).toBe(name)
  await act(async () => useUi.getState().answerConfirm(false))
  expect(api.gitCheckout).not.toHaveBeenCalled()
  await pick()
  await act(async () => useUi.getState().answerConfirm(true))
  expect(api.gitCheckout).toHaveBeenCalledWith(root, name, name === 'feature' ? 'local' : 'remote')
  expect(api.gitCheckout).toHaveBeenCalledOnce()
  expect(useUi.getState().confirmReq).toBeNull()
})
it.each(['feature', 'origin/main'])(
  'checks out %s directly when selected with Enter',
  async (name) => {
    await act(async () =>
      renderer.render(
        <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
      ),
    )
    const trigger = Array.from(host.querySelectorAll<HTMLButtonElement>('aside button')).find(
      (button) => button.textContent === 'All branches',
    )!
    await act(async () => trigger.click())
    const branch = Array.from(
      host.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ).find((button) => button.title.startsWith(name))!
    await act(async () => {
      branch.focus()
      branch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await act(async () => vi.waitFor(() => expect(api.gitCheckout).toHaveBeenCalledOnce()))
    expect(api.gitCheckout).toHaveBeenCalledWith(
      root,
      name,
      name === 'feature' ? 'local' : 'remote',
    )
    expect(useUi.getState().confirmReq).toBeNull()
  },
)
it('keeps checkout confirmation for a local branch context menu inside the picker', async () => {
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const trigger = Array.from(host.querySelectorAll<HTMLButtonElement>('aside button')).find(
    (button) => button.textContent === 'All branches',
  )!
  await act(async () => trigger.click())
  const branch = Array.from(
    host.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
  ).find((button) => button.title.startsWith('feature'))!
  await act(async () => branch.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
  const checkout = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
  ).find((button) => button.textContent === 'Check out')!
  await act(async () => checkout.click())
  expect(api.gitCheckout).not.toHaveBeenCalled()
  expect(useUi.getState().confirmReq?.message).toBe('feature')
  await act(async () => useUi.getState().answerConfirm(false))
  expect(api.gitCheckout).not.toHaveBeenCalled()
})
it('executes cherry-pick from its options without a second prompt', async () => {
  await act(async () =>
    renderer.render(
      <GitHistoryDialogs
        dialog={{
          root,
          action: 'cherry-pick',
          head,
          branch: 'main',
          commit: {
            sha: head,
            parents: ['b'.repeat(40)],
            author: 'User',
            email: 'user@example.test',
            time: 1,
            subject: 'Pick this change',
          },
        }}
        onClose={() => {}}
        onChanged={() => {}}
      />,
    ),
  )
  const button = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) => button.textContent === 'Cherry-pick this commit',
  )!
  await act(async () => button.click())
  expect(api.gitHistoryAction).toHaveBeenCalledWith(
    root,
    expect.objectContaining({ action: 'cherry-pick', sha: head }),
  )
  expect(useUi.getState().confirmReq).toBeNull()
})
it.each(['enabled', 'disabled', 'closed'])(
  'waits for the current project settings on focus before background fetch (%s)',
  async (state) => {
    vi.useFakeTimers()
    forgetRepositoryNavigation(root)
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    const fetch = vi.spyOn(api, 'gitFetch').mockResolvedValue('')
    const preferences = { ...useGit.getState().preferences, backgroundFetch: true }
    useGit.setState({ projectPreferences: { [root]: preferences } })
    await act(async () =>
      renderer.render(
        <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
      ),
    )
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    vi.mocked(useGit.getState().loadProjectPreferences).mockImplementationOnce(async () => {
      await pending
      useGit.setState({
        projectPreferences: { [root]: { ...preferences, backgroundFetch: state !== 'disabled' } },
      })
    })
    vi.mocked(document.hasFocus).mockReturnValue(true)
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(fetch).not.toHaveBeenCalled()
    if (state === 'closed') await act(async () => renderer.render(null))
    await act(async () => finish())
    expect(fetch.mock.calls).toEqual(state === 'enabled' ? [[root, 'background']] : [])
    forgetRepositoryNavigation(root)
  },
)

it('refreshes an explicitly saved file only in the matching workspace, deferring inactive windows', async () => {
  const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  useSettings.setState({ gitAutoRefresh: false })
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const refresh = vi.mocked(useGit.getState().refresh)
  refresh.mockClear()
  const bump = vi.spyOn(useTabs.getState(), 'bump')
  const notify = nativeEvents.get('gitgt:repository-changed')!
  await act(async () => notify({ payload: '/another/repository' }))
  expect(bump).not.toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
  await act(async () => notify({ payload: root }))
  expect(bump).toHaveBeenCalledExactlyOnceWith(root)
  expect(refresh).toHaveBeenCalledExactlyOnceWith(root, true, false)
  focus.mockReturnValue(false)
  await act(async () => window.dispatchEvent(new Event('blur')))
  await act(async () => {
    notify({ payload: root })
    notify({ payload: root })
  })
  expect(bump).toHaveBeenCalledTimes(1)
  focus.mockReturnValue(true)
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(bump).toHaveBeenCalledTimes(2)
  expect(refresh).toHaveBeenCalledTimes(2)
})
it('refreshes only the active visible focused project and cancels scheduling on unmount', async () => {
  vi.useFakeTimers()
  const fetch = vi.spyOn(api, 'gitFetch').mockResolvedValue('')
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  useSettings.setState({ gitAutoRefresh: true })
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const refresh = vi.mocked(useGit.getState().refresh)
  expect(refresh).toHaveBeenCalledTimes(1)
  await act(async () => vi.advanceTimersByTimeAsync(5000))
  expect(refresh).toHaveBeenCalledTimes(2)
  vi.mocked(document.hasFocus).mockReturnValue(false)
  await act(async () => window.dispatchEvent(new Event('blur')))
  await act(async () => {
    window.dispatchEvent(new Event('gitgt:repository-changed'))
    window.dispatchEvent(new Event('gitgt:repository-changed'))
    await vi.advanceTimersByTimeAsync(10000)
  })
  expect(refresh).toHaveBeenCalledTimes(2)
  vi.mocked(document.hasFocus).mockReturnValue(true)
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(refresh).toHaveBeenCalledTimes(3)
  expect(fetch).not.toHaveBeenCalled()
})

it.each([
  [true, 'git.readCancelled'],
  [true, 'git.noRemote'],
  [false, 'git.readCancelled'],
  [false, 'git.noRemote'],
] as const)(
  'keeps the scheduled local reads after a skipped fetch (status: %s, reason: %s)',
  async (autoRefresh, code) => {
    vi.useFakeTimers()
    forgetRepositoryNavigation(root)
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const log = vi.spyOn(logApi, 'recordErrorLog').mockImplementation(() => {})
    vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([])
    vi.spyOn(api, 'gitStashList').mockResolvedValue({ entries: [], hasMore: false })
    const fetch = vi.spyOn(api, 'gitFetch').mockRejectedValue({ code, params: {} })
    const bump = vi.spyOn(useTabs.getState(), 'bump')
    useSettings.setState({ gitAutoRefresh: autoRefresh })
    const interval = autoRefresh ? 5000 : 180000
    useGit.setState({
      projectPreferences: { [root]: { ...useGit.getState().preferences, backgroundFetch: true } },
      indexPending: { [root]: 1 },
    })
    try {
      await act(async () =>
        renderer.render(
          <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
        ),
      )
      const status = vi.mocked(useGit.getState().refresh).mockClear()
      const branches = vi.mocked(useGit.getState().loadBranches).mockClear()
      await act(async () => vi.advanceTimersByTimeAsync(interval))
      expect(fetch).not.toHaveBeenCalled()
      expect(status).not.toHaveBeenCalled()
      expect(branches).not.toHaveBeenCalled()

      // A blocked fetch must not spend the next 15 minutes' opportunity.
      await act(async () => useGit.setState({ indexPending: {} }))
      await act(async () => vi.advanceTimersByTimeAsync(interval))
      expect(fetch).toHaveBeenCalledExactlyOnceWith(root, 'background')
      expect(status).toHaveBeenCalledTimes(autoRefresh ? 1 : 0)
      expect(branches).toHaveBeenCalledExactlyOnceWith(root, true)
      expect(bump).not.toHaveBeenCalled()
      expect(log).not.toHaveBeenCalled()
    } finally {
      await act(async () => useGit.setState({ indexPending: {} }))
      forgetRepositoryNavigation(root)
    }
  },
)

it.each(['toolbar', 'menu', 'mascot'])(
  'shares the Fetch All preference and preserves local refresh from the %s',
  async (source) => {
    vi.useFakeTimers()
    const fetch = vi.spyOn(api, 'gitFetch').mockResolvedValue('')
    const status = useGit.getState().statuses[root]
    const bump = vi.spyOn(useTabs.getState(), 'bump')
    await act(async () =>
      renderer.render(
        <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
      ),
    )
    const trigger = () => {
      if (source === 'toolbar')
        host.querySelector<HTMLButtonElement>('[data-git-action="refresh"]')!.click()
      else if (source === 'menu')
        window.dispatchEvent(new CustomEvent('gitgt:git-action', { detail: 'refresh' }))
      else currentMascotProject()!.refreshAndFetch()
    }
    await act(async () => {
      trigger()
      expect(fetch).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(bump).toHaveBeenCalledWith(root)
    expect(fetch.mock.calls).toEqual([[root, 'refresh']])
    expect(bump.mock.invocationCallOrder[0]).toBeLessThan(fetch.mock.invocationCallOrder[0])
    expect(useGit.getState().statuses[root]).toBe(status)
    expect(useGit.getState().refresh).toHaveBeenCalledTimes(2)
    bump.mockClear()
    await act(async () => {
      trigger()
      // Recheck the current choice even when the setting changed during a pending local read.
      const prefs = useGit.getState().projectPreferences[root]!
      useGit.setState({ projectPreferences: { [root]: { ...prefs, refreshFetchAll: false } } })
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(useGit.getState().refresh).toHaveBeenCalledTimes(3)
    expect(bump).toHaveBeenCalledExactlyOnceWith(root)
    expect(fetch).toHaveBeenCalledOnce()
  },
)

it.each(['toolbar', 'menu'])(
  'opens the sole remote or lets the user choose a name via the %s',
  async (source) => {
    const open = vi.spyOn(api, 'gitOpenRemote').mockResolvedValue(undefined)
    const list = vi.spyOn(api, 'gitRemotes')
    await act(async () =>
      renderer.render(
        <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
      ),
    )
    const button = host.querySelector<HTMLButtonElement>('[data-git-action="remote"]')!
    const trigger = () =>
      act(async () => {
        if (source === 'toolbar') button.click()
        else window.dispatchEvent(new CustomEvent('gitgt:git-action', { detail: 'remote' }))
      })
    expect(host.querySelector(`button[aria-label="${t('管理远程仓库')}"]`)).toBeNull()
    expect(button.querySelectorAll('svg')).toHaveLength(1)
    expect(list).not.toHaveBeenCalled()
    for (const names of [['team/fork'], ['origin', 'team/fork'], ['a', 'b', 'origin']]) {
      list.mockResolvedValue(names.map((name) => ({ name, url: '' })))
      await trigger()
      expect(list).toHaveBeenLastCalledWith(root, expect.any(String), true)
      const items = [
        ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] [data-menu-index]'),
      ]
      if (names.length === 1) expect(items).toHaveLength(0)
      else {
        expect(open).not.toHaveBeenCalled()
        expect(items.map((item) => item.textContent)).toEqual(names)
        await act(async () => items.at(-1)!.click())
      }
      expect(open).toHaveBeenCalledExactlyOnceWith(root, names.at(-1))
      expect(document.querySelector('[data-context-menu]')).toBeNull()
      open.mockClear()
    }
  },
)

it('never opens a default repository after an empty, cancelled or stale remote lookup', async () => {
  const open = vi.spyOn(api, 'gitOpenRemote').mockResolvedValue(undefined)
  const report = vi.spyOn(gitErrors, 'reportGitError').mockImplementation(() => {})
  const list = vi.spyOn(api, 'gitRemotes').mockResolvedValue([])
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const trigger = () =>
    act(async () => host.querySelector<HTMLButtonElement>('[data-git-action="remote"]')!.click())
  await trigger()
  expect(open).not.toHaveBeenCalled()
  expect(report).toHaveBeenCalledWith({ code: 'git.noRemote' }, root)
  for (const cause of ['escape', 'switch']) {
    let finish!: () => void
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve([{ name: 'origin', url: '' }])
        }),
    )
    await trigger()
    await act(async () => {
      if (cause === 'switch') useWorkspace.setState({ activeRootId: '/other' })
      else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(api.gitCancelRead).toHaveBeenCalledWith(list.mock.lastCall![1])
    await act(async () => finish())
    expect(open).not.toHaveBeenCalled()
    expect(document.querySelector('[data-context-menu]')).toBeNull()
  }
})

it('places sidebar Tags below All branches and keeps toolbar Add/Remove distinct', async () => {
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const sidebar = host.querySelector('aside')!,
    buttons = Array.from(sidebar.querySelectorAll<HTMLButtonElement>('button'))
  const all = buttons.findIndex((button) => button.textContent === 'All branches'),
    tags = buttons.findIndex((button) => button.textContent === 'Tags')
  expect(tags).toBe(all + 1)
  await act(async () => buttons[tags].click())
  expect(host.querySelector('[data-tags-mode]')?.getAttribute('data-tags-mode')).toBe('browse')
  await act(async () => host.querySelector<HTMLButtonElement>('[data-git-action="tag"]')!.click())
  expect(host.querySelector('[data-tags-mode]')?.getAttribute('data-tags-mode')).toBe('manage')
})

it.each(['sidebar title', 'lower-left tag icon'])(
  'offers local tag synchronization from the %s context menu',
  async (surface) => {
    await act(async () =>
      renderer.render(
        <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
      ),
    )
    const tagButtons = [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="Tags"]')]
    const target =
      surface === 'sidebar title'
        ? tagButtons.find((button) => button.closest('aside'))
        : tagButtons.find((button) => !button.closest('aside'))
    expect(target).toBeDefined()
    await act(async () =>
      target!.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: 40,
          clientY: 50,
        }),
      ),
    )
    const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
    expect(menu.textContent).toContain('Sync tags')
    const sync = [...menu.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Sync tags',
    )!
    await act(async () => sync.click())
    await vi.waitFor(() => expect(host.querySelector('[data-tag-sync-dialog]')).not.toBeNull())
  },
)

it('keeps All branches context actions focused on organizing and deleting other local branches', async () => {
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const trigger = [...host.querySelectorAll<HTMLButtonElement>('aside button')].find(
    (button) => button.textContent?.trim() === 'All branches',
  )!
  await act(async () =>
    trigger.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 30,
        clientY: 40,
      }),
    ),
  )
  const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
  const items = [...menu.querySelectorAll<HTMLButtonElement>('button')].map((button) =>
    button.textContent?.trim(),
  )
  expect(items).toEqual([t('分支整理'), 'Delete other local branches'])
  expect(menu.querySelector('button svg')).toBeNull()
  await act(async () => [...menu.querySelectorAll<HTMLButtonElement>('button')].at(-1)!.click())
  await vi.waitFor(() =>
    expect(host.querySelector('[data-cleanup-kind="branches"]')).not.toBeNull(),
  )
})

it.each(
  (['sidebar heading', 'all branches', 'footer branch'] as const).flatMap((surface) =>
    (['ready', 'busy', 'not a repository'] as const).map((state) => ({ surface, state })),
  ),
)('shares branch organization from $surface while $state', async ({ surface, state }) => {
  const status = useGit.getState().statuses[root]!
  useGit.setState({
    busy: state === 'busy' ? 'fetch' : null,
    statuses: { [root]: { ...status, isRepo: state !== 'not a repository' } },
  })
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const sidebar = [...host.querySelectorAll<HTMLButtonElement>('aside button')]
  const trigger =
    surface === 'sidebar heading'
      ? sidebar.find((button) => button.textContent?.trim() === t('git.branches'))!
      : surface === 'all branches'
        ? sidebar.find((button) => button.textContent?.trim() === t('git.allBranches'))!
        : host.querySelector<HTMLButtonElement>(
            `button[aria-label="${t('branch.searchPlaceholder')}"]`,
          )!
  await act(async () =>
    trigger.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 }),
    ),
  )
  const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
  const choices = [...menu.querySelectorAll<HTMLButtonElement>('button')]
  const organize = choices.filter((button) => button.textContent?.trim() === t('分支整理'))
  expect(organize).toHaveLength(1)
  expect(organize[0].disabled).toBe(state !== 'ready')
  expect(menu.textContent?.includes(t('git.sidebar.flatBranches'))).toBe(
    surface === 'sidebar heading',
  )
  expect(choices.at(-1)?.textContent).toBe(t('git.clearBranches'))
  if (state === 'ready') expect(choices.at(-1)?.className).toContain('text-danger')
  await act(async () => organize[0].click())
  if (state === 'ready') {
    await vi.waitFor(() =>
      expect(host.querySelector('[data-cleanup-kind="organize"]')).not.toBeNull(),
    )
  } else expect(host.querySelector('[data-cleanup-kind]')).toBeNull()
})

it('opens the active project folder rather than its Git metadata directory', async () => {
  vi.spyOn(api, 'projectOpenDirectory').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitOpenDirectory').mockResolvedValue(undefined)
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  await act(async () =>
    host.querySelector<HTMLButtonElement>('[data-git-action="folder"]')!.click(),
  )
  expect(api.projectOpenDirectory).toHaveBeenCalledWith(root)
  expect(api.gitOpenDirectory).not.toHaveBeenCalled()
})

it('shows an independently selected detached HEAD while keeping local branches available', async () => {
  const current = useGit.getState().statuses[root]
  useGit.setState({
    statuses: { [root]: { ...current, branch: '(detached)' } },
    branches: { [root]: { ...useGit.getState().branches[root], detached: true } },
  })
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Repo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  expect(host.querySelector('[aria-current="true"]')?.textContent).toContain('HEAD')
  expect(host.querySelector('[title="main"]')).not.toBeNull()
  expect(host.querySelector('[title="feature"]')).not.toBeNull()
})

it.each(['merge', 'cherry-pick', 'rebase', 'revert', 'am'] as const)(
  'keeps independent toolbar and native menu actions available during %s conflicts',
  async (kind) => {
    const status = useGit.getState().statuses[root]!
    useGit.setState({
      statuses: {
        [root]: {
          ...status,
          operation: { kind, label: kind, canSkip: kind !== 'merge' },
          conflicts: [{ path: 'file.txt', status: 'UU' }],
        },
      },
    })
    const menus: Record<string, boolean>[] = []
    const capture = (event: Event) => menus.push((event as CustomEvent).detail.enabled)
    window.addEventListener('gitgt:menu-state', capture)
    try {
      await act(async () =>
        renderer.render(
          <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
        ),
      )
      for (const action of ['stash', 'push', 'branch', 'fetch', 'refresh', 'tag']) {
        expect(
          host.querySelector<HTMLButtonElement>(`[data-git-action="${action}"]`)!.disabled,
          action,
        ).toBe(false)
        expect(menus.at(-1)![`git:${action}`], action).toBe(true)
      }
      for (const action of ['continue', 'pull', 'undo'])
        expect(menus.at(-1)![`git:${action}`], action).toBe(false)
      expect(menus.at(-1)!['git:apply-stash']).toBe(true)
      expect(menus.at(-1)!['git:clear-stash']).toBe(true)
      await act(async () =>
        host.querySelector<HTMLButtonElement>('[data-git-action="stash"]')!.click(),
      )
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
        t('git.stashChanges'),
      )
    } finally {
      window.removeEventListener('gitgt:menu-state', capture)
    }
  },
)

it('queues an explicit refresh requested while an earlier refresh is pending', async () => {
  vi.useFakeTimers()
  let finish!: (output: string) => void
  const fetch = vi.spyOn(api, 'gitFetch').mockReturnValue(
    new Promise<string>((resolve) => {
      finish = resolve
    }),
  )
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const refresh = vi.mocked(useGit.getState().refresh)
  const initialCalls = refresh.mock.calls.length
  const button = host.querySelector<HTMLButtonElement>('[data-git-action="refresh"]')!
  const epoch = useTabs.getState().diffEpoch[root] ?? 0
  await act(async () => button.click())
  await act(async () => button.click())
  await act(async () => vi.advanceTimersByTimeAsync(500))
  expect(refresh).toHaveBeenCalledTimes(initialCalls + 2)
  expect(fetch).not.toHaveBeenCalled()
  await act(async () => vi.advanceTimersByTimeAsync(500))
  expect(useTabs.getState().diffEpoch[root]).toBe(epoch + 1)
  expect(fetch.mock.calls).toEqual([[root, 'refresh']])
  expect(button.disabled).toBe(true)
  await act(async () => {
    button.click()
    currentMascotProject()!.refreshAndFetch()
    finish('')
    await vi.advanceTimersByTimeAsync(600)
  })
  expect(fetch).toHaveBeenCalledOnce()
  expect(button.disabled).toBe(false)
})

it('runs a single Fetch after the queued companion refresh and skips stale projects', async () => {
  vi.useFakeTimers()
  const fetch = vi.spyOn(api, 'gitFetch').mockResolvedValue('')
  await act(async () =>
    renderer.render(
      <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
    ),
  )
  const refresh = vi.mocked(useGit.getState().refresh)
  const initialCalls = refresh.mock.calls.length
  const button = host.querySelector<HTMLButtonElement>('[data-git-action="refresh"]')!
  await act(async () => {
    button.click()
    currentMascotProject()!.refreshAndFetch()
    currentMascotProject()!.refreshAndFetch()
  })
  await act(async () => vi.advanceTimersByTimeAsync(500))
  expect(refresh).toHaveBeenCalledTimes(initialCalls + 2)
  expect(fetch).not.toHaveBeenCalled()
  await act(async () => vi.advanceTimersByTimeAsync(500))
  expect(fetch.mock.calls).toEqual([[root, 'refresh']])
  await act(async () => {
    button.click()
    useWorkspace.setState({ activeRootId: '/other' })
    await vi.advanceTimersByTimeAsync(600)
  })
  expect(fetch).toHaveBeenCalledOnce()
  await act(async () => {
    useWorkspace.setState({ activeRootId: root })
    currentMascotProject()!.refreshAndFetch()
  })
  await act(async () => renderer.render(null))
  await act(async () => vi.advanceTimersByTimeAsync(600))
  expect(fetch).toHaveBeenCalledOnce()
})

it('keeps an editor-owned Action in its dialog but continues showing toolbar progress in the shell', async () => {
  const progress: string[] = []
  const read = (event: Event) => progress.push((event as CustomEvent<string>).detail)
  const previous = useGit.getState().actionExecution
  window.addEventListener('gitgt:operation', read)
  try {
    await act(async () =>
      renderer.render(
        <GitWorkspace root={root} name="Demo" onWorktree={() => {}} onSettings={() => {}} />,
      ),
    )
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.actions.title')}"]`)!
        .click(),
    )
    const edit = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
      (item) => item.textContent?.trim() === t('git.actions.edit'),
    )!
    await act(async () => edit.click())
    const action = { root, name: 'Export report', id: 'running' }
    progress.length = 0
    await act(async () =>
      useGit.setState({ busy: action.name, actionExecution: { ...action, inDialog: true } }),
    )
    expect(progress.filter(Boolean)).toEqual([])
    expect(host.querySelector('[role="dialog"] [data-notice-kind="info"]')?.textContent).toContain(
      action.name,
    )
    await act(async () => useGit.setState({ actionExecution: action }))
    expect(progress.at(-1)).toBe(gitOperationLabel(action.name, t) + '…')
  } finally {
    window.removeEventListener('gitgt:operation', read)
    await act(async () => useGit.setState({ busy: null, actionExecution: previous }))
  }
})
