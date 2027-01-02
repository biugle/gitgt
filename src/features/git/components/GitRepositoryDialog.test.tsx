import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitRepositoryDialog } from './GitRepositoryDialog'
import { api, type GitBranchPage, type GitRepositoryRefs } from '../lib/ipc'
import { useGit } from '../store/git'
import { useWorkspace } from '../store/workspace'
import { useUi } from '../store/ui'
import { applyLocale, t } from '../i18n'
it('keeps the same focused search input and caret through debounced branch reads', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const page: GitBranchPage = {
    current: 'main',
    detached: false,
    head: 'a'.repeat(40),
    branches: [],
    remotes: [],
    hasMore: false,
    nextCursor: '',
  }
  let finish!: (value: GitBranchPage) => void
  vi.spyOn(api, 'gitBranchPage')
    .mockResolvedValueOnce(page)
    .mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog
          root="/focus-test"
          mode="branches"
          onClose={() => {}}
          onChanged={() => {}}
        />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(host.querySelector('input')).not.toBeNull()))
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.repo.deleteBranches'))!
        .click(),
    )
    const input = host.querySelector<HTMLInputElement>('input')!
    input.focus()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'feature',
      )
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.setSelectionRange(3, 3)
    })
    await act(async () => vi.waitFor(() => expect(api.gitBranchPage).toHaveBeenCalledTimes(2)))
    expect(host.querySelector('input')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(3)
    await act(async () => finish(page))
    expect(host.querySelector('input')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('feature')
    expect(input.selectionStart).toBe(3)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('uses branch-list arrows to select, locate with ArrowRight and switch with Enter', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  const initialWorkspace = useWorkspace.getState()
  const root = '/branch-keyboard-test'
  const close = vi.fn()
  useGit.setState({ busy: null })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Keyboard branches', isGitRepo: true }],
    activeRootId: root,
  })
  vi.spyOn(useGit.getState(), 'loadBranches').mockResolvedValue(undefined)
  vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
  const page: GitBranchPage = {
    current: 'main',
    detached: false,
    head: 'a'.repeat(40),
    branches: [
      {
        name: 'main',
        kind: 'local',
        current: true,
        upstream: '',
        sha: 'a'.repeat(40),
        time: 2,
        subject: 'main',
      },
      {
        name: 'feature',
        kind: 'local',
        current: false,
        upstream: '',
        sha: 'b'.repeat(40),
        time: 1,
        subject: 'feature',
      },
      {
        name: 'origin/feature',
        kind: 'remote',
        current: false,
        upstream: '',
        sha: 'c'.repeat(40),
        time: 0,
        subject: 'remote feature',
      },
    ],
    remotes: [],
    hasMore: false,
    nextCursor: '',
  }
  const branchTip = vi.spyOn(api, 'gitBranchTip').mockResolvedValue('b'.repeat(40))
  const checkout = vi.spyOn(api, 'gitCheckout').mockResolvedValue('')
  vi.spyOn(api, 'gitBranchPage').mockResolvedValue(page)
  vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([])
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const confirm = vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog root={root} mode="branches" onClose={close} onChanged={() => {}} />,
      ),
    )
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.repo.deleteBranches'))!
        .click(),
    )
    await act(async () =>
      vi.waitFor(() => expect(host.querySelector('[data-branch-ref="local:main"]')).not.toBeNull()),
    )
    const search = host.querySelector<HTMLInputElement>(
      'input[placeholder="' + t('branch.searchPlaceholder') + '"]',
    )!
    await act(async () =>
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
    )
    expect(
      host.querySelector('[data-branch-ref="local:feature"]')?.getAttribute('data-active'),
    ).toBe('true')
    await act(async () =>
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })),
    )
    expect(branchTip).toHaveBeenCalledWith(root, 'feature', expect.any(String), 'local')
    search.setSelectionRange(0, 0)
    await act(async () =>
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })),
    )
    const branchMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    const firstAction = document.activeElement as HTMLButtonElement
    expect(branchMenu.contains(firstAction)).toBe(true)
    await act(async () =>
      firstAction.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })),
    )
    expect(branchMenu.contains(document.activeElement)).toBe(true)
    await act(async () =>
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      ),
    )
    expect(document.querySelector('[data-context-menu]')).toBeNull()
    expect(document.activeElement).toBe(search)
    await act(async () =>
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )
    await act(async () =>
      vi.waitFor(() => expect(checkout).toHaveBeenCalledWith(root, 'feature', 'local')),
    )
    expect(confirm).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledOnce()

    const refFilter = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.repo.refFilter')}"]`,
    )!
    await act(async () => refFilter.click())
    const remoteOption = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]'),
    ].find((button) => button.textContent?.trim() === t('git.repo.typeRemote'))!
    await act(async () => remoteOption.click())
    await act(async () =>
      vi.waitFor(() =>
        expect(host.querySelector('[data-branch-ref="remote:origin/feature"]')).not.toBeNull(),
      ),
    )
    await act(async () =>
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )
    await act(async () =>
      vi.waitFor(() => expect(checkout).toHaveBeenCalledWith(root, 'origin/feature', 'remote')),
    )
    expect(confirm).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    useWorkspace.setState(initialWorkspace, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it.each(['row', 'search'])('locates HEAD on Enter from the current branch %s', async (origin) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  const initialWorkspace = useWorkspace.getState()
  const root = '/current-branch-location-test'
  const close = vi.fn()
  const onChanged = vi.fn()
  const head = 'a'.repeat(40)
  useGit.setState({ busy: null })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Current branch', isGitRepo: true }],
    activeRootId: root,
  })
  vi.spyOn(useGit.getState(), 'loadBranches').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitBranchPage').mockResolvedValue({
    current: 'main',
    detached: false,
    head,
    branches: [
      {
        name: 'main',
        kind: 'local',
        current: true,
        upstream: '',
        sha: head,
        time: 2,
        subject: 'current head',
      },
    ],
    remotes: [],
    hasMore: false,
    nextCursor: '',
  })
  const branchTip = vi.spyOn(api, 'gitBranchTip').mockResolvedValue(head)
  const checkout = vi.spyOn(api, 'gitCheckout').mockResolvedValue('')
  vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([])
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const graphJump = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  window.addEventListener('git:graph-jump', graphJump)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog root={root} mode="branches" onClose={close} onChanged={onChanged} />,
      ),
    )
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.repo.deleteBranches'))!
        .click(),
    )
    await act(async () =>
      vi.waitFor(() => expect(host.querySelector('[data-branch-ref="local:main"]')).not.toBeNull()),
    )
    const target = host.querySelector<HTMLElement>(
      origin === 'row'
        ? '[data-branch-ref="local:main"]'
        : `input[placeholder="${t('branch.searchPlaceholder')}"]`,
    )!
    target.focus()
    if (origin === 'search') {
      for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
        await act(async () => {
          for (const key of ['Escape', 'Enter'])
            target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...ime }))
        })
      }
      expect(close).not.toHaveBeenCalled()
      expect(branchTip).not.toHaveBeenCalled()
    }
    await act(async () =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )

    expect(branchTip).toHaveBeenCalledWith(root, 'main', expect.any(String), 'local')
    expect(checkout).not.toHaveBeenCalled()
    expect(graphJump).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: { root, sha: head, ref: { name: 'main', kind: 'local' } },
      }),
    )
    expect(close).toHaveBeenCalledOnce()
    expect(onChanged).not.toHaveBeenCalled()
    // A native tip lookup can finish after the dialog was dismissed despite cancellation.
    let finish!: (sha: string) => void
    branchTip.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    await act(async () =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )
    expect(branchTip).toHaveBeenCalledTimes(2)
    await act(async () => renderer.render(null))
    expect(api.gitCancelRead).toHaveBeenCalledWith(branchTip.mock.calls[1][2])
    await act(async () => finish(head))
    expect(graphJump).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
  } finally {
    window.removeEventListener('git:graph-jump', graphJump)
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    useWorkspace.setState(initialWorkspace, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('closes the push dialog on its backdrop but not when pressing inside the panel', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const refs: GitRepositoryRefs = {
    head: 'a'.repeat(40),
    current: 'main',
    tagSnapshot: '',
    remotes: [],
    refs: [{ name: 'main', kind: 'local', sha: 'a'.repeat(40), upstream: '' }],
  }
  vi.spyOn(api, 'gitRepositoryRefs').mockResolvedValue(refs)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const close = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog root="/close-test" mode="push" onClose={close} onChanged={() => {}} />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(api.gitRepositoryRefs).toHaveBeenCalledOnce()))
    const currentPushBranch = host.querySelector('[title="main"] .text-fg')!
    expect(currentPushBranch.classList).toContain('text-fg')
    expect(currentPushBranch.classList).toContain('font-semibold')
    const backdrop = host.querySelector<HTMLElement>('[data-shortcut-dialog]')!
    const panel = host.querySelector<HTMLElement>('[role="dialog"]')!
    expect(
      host
        .querySelector<HTMLInputElement>(`input[aria-label="${t('git.repo.pushTags')}"]`)
        ?.closest('label')?.className,
    ).not.toContain('text-danger')
    await act(async () => panel.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(close).not.toHaveBeenCalled()
    await act(async () => backdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(close).toHaveBeenCalledOnce()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('selects local branches by default and requires explicit remote and force deletion choices', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const page: GitBranchPage = {
    current: 'main',
    detached: false,
    head: 'a'.repeat(40),
    remotes: [
      { name: 'origin', url: '/remote.git' },
      { name: 'backup', url: '/backup.git' },
    ],
    branches: [
      {
        name: 'main',
        kind: 'local',
        current: true,
        upstream: 'origin/main',
        sha: 'a'.repeat(40),
        time: 3,
        subject: 'main',
      },
      {
        name: 'feature',
        kind: 'local',
        current: false,
        upstream: 'origin/feature',
        sha: 'b'.repeat(40),
        time: 2,
        subject: 'feature',
      },
      {
        name: 'origin/feature',
        kind: 'remote',
        current: false,
        upstream: '',
        sha: 'b'.repeat(40),
        time: 2,
        subject: 'feature',
      },
      {
        name: 'backup/feature',
        kind: 'remote',
        current: false,
        upstream: '',
        sha: 'b'.repeat(40),
        time: 2,
        subject: 'feature',
      },
    ],
    hasMore: false,
    nextCursor: '',
  }
  vi.spyOn(api, 'gitBranchPage').mockResolvedValue(page)
  vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([])
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog
          root="/branch-selection-test"
          mode="branches"
          onClose={() => {}}
          onChanged={() => {}}
        />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(api.gitBranchPage).toHaveBeenCalledOnce()))
    await act(async () => vi.waitFor(() => expect(api.gitWorktreeList).toHaveBeenCalledOnce()))
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.repo.deleteBranches'))!
        .click(),
    )

    const checkbox = (label: string) =>
      host.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${label}"]`)!
    const currentBranchName = checkbox('main').closest('.grid')?.querySelector('.text-fg')!
    expect(currentBranchName).not.toBeNull()
    expect(currentBranchName?.classList).toContain('text-fg')
    expect(currentBranchName?.classList).toContain('font-semibold')
    const localHeader = checkbox(t('git.repo.selectLocalRefs'))
    await act(async () => localHeader.click())
    expect(checkbox('feature').checked).toBe(true)
    expect(checkbox('origin/feature').checked).toBe(false)
    expect(checkbox('backup/feature').checked).toBe(false)
    expect(checkbox('main').disabled).toBe(true)
    expect(checkbox('origin/feature').closest('.grid')?.textContent).toContain('origin.Remote')
    expect(checkbox('backup/feature').closest('.grid')?.textContent).toContain('backup.Remote')

    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.repo.selectLoaded')}"]`)!
        .click(),
    )
    expect(checkbox('feature').checked).toBe(true)
    expect(checkbox('origin/feature').checked).toBe(true)
    expect(checkbox('backup/feature').checked).toBe(true)
    expect(checkbox(t('git.repo.deleteRemoteBranches')).checked).toBe(false)
    expect(checkbox(t('git.repo.forceDelete')).checked).toBe(false)
    expect(checkbox(t('git.repo.deleteRemoteBranches')).closest('label')?.className).toContain(
      'text-danger',
    )
    expect(checkbox(t('git.repo.forceDelete')).closest('label')?.className).toContain('text-danger')
    expect([...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)?.disabled).toBe(true)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('labels local-only and worktree branches and keeps occupied branches undeletable under force', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const page: GitBranchPage = {
    current: 'main',
    detached: false,
    head: 'a'.repeat(40),
    remotes: [{ name: 'origin', url: '/origin.git' }],
    branches: [
      {
        name: 'main',
        kind: 'local',
        current: true,
        upstream: 'origin/main',
        sha: 'a'.repeat(40),
        time: 3,
        subject: 'main',
      },
      {
        name: 'only-local',
        kind: 'local',
        current: false,
        upstream: '',
        sha: 'b'.repeat(40),
        time: 2,
        subject: 'only local',
      },
      {
        name: 'busy',
        kind: 'local',
        current: false,
        upstream: '',
        sha: 'c'.repeat(40),
        time: 1,
        subject: 'busy',
      },
    ],
    hasMore: false,
    nextCursor: '',
  }
  vi.spyOn(api, 'gitBranchPage').mockResolvedValue(page)
  vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([{ branch: 'busy' }])
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog
          root="/branch-worktree-label-test"
          mode="branches"
          onClose={() => {}}
          onChanged={() => {}}
        />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(api.gitBranchPage).toHaveBeenCalledOnce()))
    await act(async () => vi.waitFor(() => expect(api.gitWorktreeList).toHaveBeenCalledOnce()))
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.repo.deleteBranches'))!
        .click(),
    )
    const checkbox = (label: string) =>
      host.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${label}"]`)!
    const localOnlyLabel = `only-local ${t('git.repo.onlyLocal')}`
    const busyLabel = `busy ${t('git.repo.onlyLocal')} ${t('git.repo.usedByWorktree')}`
    const checkboxLabels = () =>
      [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((input) =>
        input.getAttribute('aria-label'),
      )
    await act(async () => vi.waitFor(() => expect(checkboxLabels()).toContain(busyLabel)))
    expect(
      checkboxLabels().filter(
        (label) =>
          label?.startsWith('main') || label?.startsWith('busy') || label?.startsWith('only-local'),
      ),
    ).toEqual(['main', busyLabel, localOnlyLabel])
    expect(checkbox(localOnlyLabel).closest('.grid')?.textContent).toContain(
      t('git.repo.onlyLocal'),
    )
    expect(checkbox(busyLabel).closest('.grid')?.textContent).toContain(
      t('git.repo.usedByWorktree'),
    )
    expect(checkbox(busyLabel).disabled).toBe(true)
    await act(async () => checkbox(localOnlyLabel).click())
    const deleteButton = [...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)!
    expect(deleteButton.className).not.toContain('git-button-danger')
    await act(async () => checkbox(t('git.repo.forceDelete')).click())
    expect(deleteButton.className).toContain('git-button-danger')
    expect(checkbox(busyLabel).disabled).toBe(true)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('keeps branch deletion in its own context-menu section and protects the current branch', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const pullBranch = vi.spyOn(useGit.getState(), 'pullBranch').mockResolvedValue(true)
  const fetchBranch = vi.spyOn(useGit.getState(), 'fetchBranch').mockResolvedValue(true)
  const page: GitBranchPage = {
    current: 'main',
    detached: false,
    head: 'a'.repeat(40),
    remotes: [{ name: 'origin', url: '/origin.git' }],
    branches: [
      {
        name: 'main',
        kind: 'local',
        current: true,
        upstream: '',
        sha: 'a'.repeat(40),
        time: 3,
        subject: 'main',
      },
      {
        name: 'feature',
        kind: 'local',
        current: false,
        upstream: 'origin/feature',
        sha: 'b'.repeat(40),
        time: 2,
        subject: 'feature',
      },
      {
        name: 'origin/feature',
        kind: 'remote',
        current: false,
        upstream: '',
        sha: 'b'.repeat(40),
        time: 2,
        subject: 'feature',
      },
    ],
    hasMore: false,
    nextCursor: '',
  }
  vi.spyOn(api, 'gitBranchPage').mockResolvedValue(page)
  vi.spyOn(api, 'gitWorktreeList').mockResolvedValue([])
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog
          root="/branch-context-test"
          mode="branches"
          onClose={() => {}}
          onChanged={() => {}}
        />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(api.gitBranchPage).toHaveBeenCalledOnce()))

    const header = host.querySelector('[role="dialog"]')!.firstElementChild!
    const cleanup = header.querySelector<HTMLButtonElement>(
      `button[title="${t('git.clearBranches')}"]`,
    )!
    const organizers = [...header.querySelectorAll<HTMLButtonElement>('button')].filter(
      (button) => button.textContent === t('分支整理'),
    )
    expect(organizers).toHaveLength(1)
    expect(organizers[0].disabled).toBe(false)
    expect(
      organizers[0].compareDocumentPosition(cleanup) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    const close = header.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('common.close')}"]`,
    )!
    expect(cleanup.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.repo.deleteBranches'))!
        .click(),
    )
    await act(async () =>
      vi.waitFor(() => expect(host.querySelector('[title="feature"]')).not.toBeNull()),
    )
    const feature = host.querySelector<HTMLElement>('[title="feature"]')!.closest('.grid.h-7')!
    await act(async () =>
      feature.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 30 }),
      ),
    )
    const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
    const actions = [...menu.querySelectorAll<HTMLButtonElement>('button')]
    expect(actions.map((button) => button.textContent)).toEqual([
      t('git.graph.jump'),
      t('git.pull'),
      t('git.checkoutBranch'),
      t('git.checkoutAs'),
      t('git.copyBranchName'),
      t('打开版本对比'),
      t('git.renameBranch'),
      t('设置上游'),
      t('git.mergeBranch'),
      t('git.rebaseBranch'),
      t('git.deleteBranch'),
    ])
    expect(menu.textContent).not.toContain(t('git.clearBranches'))
    expect(menu.textContent).not.toContain(t('git.fetchBranch'))
    expect(actions.at(-1)?.className).toContain('text-danger')
    expect(actions.at(-1)?.previousElementSibling?.className).toContain('bg-line-soft')
    await act(async () => actions.find((button) => button.textContent === t('git.pull'))!.click())
    expect(pullBranch).toHaveBeenCalledWith('/branch-context-test', {
      name: 'feature',
      kind: 'local',
    })
    await act(async () =>
      feature.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 30 }),
      ),
    )
    const localDeleteMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    await act(async () =>
      [...localDeleteMenu.querySelectorAll<HTMLButtonElement>('button')].at(-1)!.click(),
    )
    const localDeleteDialog = document.querySelector<HTMLElement>(
      `[role="dialog"][aria-label="${t('git.deleteBranch')}"]`,
    )!
    expect(host.querySelector('[role="dialog"]')!.hasAttribute('inert')).toBe(true)
    const localBranchName = localDeleteDialog.querySelector<HTMLElement>('[data-branch-name]')!
    expect(localBranchName.className).toContain('text-warning')
    expect(localBranchName.className).not.toContain('font-semibold')
    const remoteDelete = await vi.waitFor(() => {
      const input = document.querySelector<HTMLInputElement>(
        `input[aria-label="${t('git.deleteRemoteBranch')}"]`,
      )
      expect(input).not.toBeNull()
      return input!
    })
    expect(remoteDelete.checked).toBe(false)
    expect(remoteDelete.disabled).toBe(false)
    await act(async () =>
      remoteDelete.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    )
    expect(localDeleteDialog.isConnected).toBe(false)
    expect(feature.isConnected).toBe(true)
    expect(host.querySelector('[role="dialog"]')!.hasAttribute('inert')).toBe(false)

    await act(async () => {
      const main = host.querySelector<HTMLElement>('[title^="main"]')!.closest('.grid.h-7')!
      main.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 30 }))
    })
    const currentMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    expect([...currentMenu.querySelectorAll<HTMLButtonElement>('button')].at(-1)?.disabled).toBe(
      true,
    )

    await act(async () => {
      const remote = host
        .querySelector<HTMLElement>('[title="origin/feature"]')!
        .closest('.grid.h-7')!
      remote.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      remote.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 30 }),
      )
    })
    const remoteMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    const remoteActions = [...remoteMenu.querySelectorAll<HTMLButtonElement>('button')]
    expect(remoteActions.map((button) => button.textContent)).toContain(t('git.fetchBranch'))
    expect(remoteActions.map((button) => button.textContent)).not.toContain(t('git.pull'))
    await act(async () =>
      remoteActions.find((button) => button.textContent === t('git.fetchBranch'))!.click(),
    )
    expect(fetchBranch).toHaveBeenCalledWith('/branch-context-test', {
      name: 'origin/feature',
      kind: 'remote',
    })
    await act(async () => {
      const remote = host
        .querySelector<HTMLElement>('[title="origin/feature"]')!
        .closest('.grid.h-7')!
      remote.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      remote.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 30 }),
      )
    })
    const remoteDeleteMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    await act(async () =>
      [...remoteDeleteMenu.querySelectorAll<HTMLButtonElement>('button')].at(-1)!.click(),
    )
    const remoteTargetChoice = await vi.waitFor(() => {
      const input = document.querySelector<HTMLInputElement>(
        `input[aria-label="${t('git.deleteRemoteBranch')}"]`,
      )
      expect(input).not.toBeNull()
      return input!
    })
    expect(remoteTargetChoice.checked).toBe(true)
    expect(remoteTargetChoice.disabled).toBe(true)
    const remoteDeleteDialog = document.querySelector<HTMLElement>(
      `[role="dialog"][aria-label="${t('git.deleteBranch')}"]`,
    )!
    const remoteBranchName = remoteDeleteDialog.querySelector<HTMLElement>('[data-branch-name]')!
    expect(remoteBranchName.className).toContain('font-semibold')
    expect(remoteBranchName.className).toContain('text-danger/90')
    expect(document.querySelector(`input[aria-label="${t('git.forceDeleteBranch')}"]`)).toBeNull()
    await act(async () =>
      [
        ...document.querySelectorAll<HTMLButtonElement>(
          `[role="dialog"][aria-label="${t('git.deleteBranch')}"] button`,
        ),
      ]
        .find((button) => button.textContent === t('common.cancel'))!
        .click(),
    )
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('chooses an existing push destination from a searchable remote branch menu', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const refs: GitRepositoryRefs = {
    head: 'a'.repeat(40),
    current: 'main',
    tagSnapshot: '',
    remotes: [{ name: 'origin', url: '/remote.git' }],
    refs: [
      { name: 'main', kind: 'local', sha: 'a'.repeat(40), upstream: 'origin/main' },
      { name: 'feature', kind: 'local', sha: 'c'.repeat(40), upstream: '' },
      { name: 'origin/main', kind: 'remote', sha: 'a'.repeat(40), upstream: '' },
      { name: 'origin/release', kind: 'remote', sha: 'b'.repeat(40), upstream: '' },
    ],
  }
  vi.spyOn(api, 'gitRepositoryRefs').mockResolvedValue(refs)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog
          root="/push-destination-test"
          mode="push"
          onClose={() => {}}
          onChanged={() => {}}
        />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(api.gitRepositoryRefs).toHaveBeenCalledOnce()))
    const label = t('git.repo.destination', { branch: 'main' })
    expect(host.querySelector(`input[aria-label="${label}"]`)).toBeNull()
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click(),
    )
    const release = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ].find((button) => button.textContent?.includes('release'))!
    await act(async () => release.click())
    expect(
      host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.textContent,
    ).toContain('release')
    const newBranchLabel = t('git.repo.destination', { branch: 'feature' })
    await act(async () =>
      host.querySelector<HTMLInputElement>('input[aria-label="feature"]')!.click(),
    )
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${newBranchLabel}"]`)!.click(),
    )
    const feature = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ].find((button) => button.textContent?.includes('feature'))!
    await act(async () => feature.click())
    const destination = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${newBranchLabel}"]`,
    )
    expect(destination?.textContent).toContain(t('git.repo.newRemoteBranch', { branch: 'feature' }))
    expect(destination?.querySelector('.text-muted')?.textContent).toBe(
      t('git.repo.newRemoteBranch', { branch: 'feature' }),
    )
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it.each(['track', 'branch', 'all'] as const)(
  'lets a renamed branch target its local name via %s',
  async (choice) => {
    const exists = choice === 'branch'
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    applyLocale('en')
    const initial = useGit.getState()
    const initialWorkspace = useWorkspace.getState()
    const root = '/push-renamed-test'
    useGit.setState({ busy: null })
    useWorkspace.setState({
      roots: [{ id: root, name: 'Push tracking', isGitRepo: true }],
      activeRootId: root,
    })
    vi.spyOn(useGit.getState(), 'loadBranches').mockResolvedValue(undefined)
    vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
    const refs: GitRepositoryRefs = {
      head: 'a'.repeat(40),
      current: 'topic/new',
      tagSnapshot: '',
      remotes: [
        { name: 'origin', url: '/remote.git' },
        { name: 'topic', url: '/topic.git' },
      ],
      refs: [
        // A remote-tracking ref with the same display name must never be submitted as a local source.
        { name: 'topic/new', kind: 'remote', sha: '9'.repeat(40), upstream: '' },
        { name: 'topic/new', kind: 'local', sha: 'b'.repeat(40), upstream: 'origin/topic/old' },
        { name: 'origin/main', kind: 'remote', sha: 'a'.repeat(40), upstream: '' },
        { name: 'origin/topic/old', kind: 'remote', sha: 'e'.repeat(40), upstream: '' },
        ...(exists
          ? [
              {
                name: 'origin/topic/new',
                kind: 'remote' as const,
                sha: 'f'.repeat(40),
                upstream: '',
              },
            ]
          : []),
        { name: 'origin/release', kind: 'remote', sha: 'd'.repeat(40), upstream: '' },
      ],
    }
    vi.spyOn(api, 'gitRepositoryRefs').mockResolvedValue(refs)
    vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
    const pushSelection = vi
      .spyOn(api, 'gitPushSelection')
      .mockResolvedValue({ output: '', trackingError: null })
    const host = document.createElement('div')
    document.body.append(host)
    const renderer = createRoot(host)
    try {
      await act(async () =>
        renderer.render(
          <GitRepositoryDialog root={root} mode="push" onClose={() => {}} onChanged={() => {}} />,
        ),
      )
      await act(async () => vi.waitFor(() => expect(api.gitRepositoryRefs).toHaveBeenCalledOnce()))

      const name = 'topic/new'
      const branch = host.querySelector<HTMLInputElement>('input[aria-label="topic/new"]')!
      const track = host.querySelector<HTMLInputElement>(
        `input[aria-label="${t('git.repo.trackBranch', { branch: name })}"]`,
      )!
      const destination = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t('git.repo.destination', { branch: name })}"]`,
      )!
      const submit = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent?.trim() === t('git.push'),
      )!
      const target = exists ? name : t('git.repo.newRemoteBranch', { branch: name })
      expect(destination.textContent).toContain('topic/old')
      expect(track.checked).toBe(true)
      await act(async () => track.click())
      expect(branch.indeterminate).toBe(true)
      expect(destination.textContent).not.toContain('topic/old')
      expect(submit.disabled).toBe(true)
      const all = host.querySelector<HTMLInputElement>(
        `input[aria-label="${t('git.repo.selectAll')}"]`,
      )!
      await act(async () => ({ track, branch, all })[choice].click())
      expect(branch.checked).toBe(true)
      expect(track.checked).toBe(true)
      expect(destination.textContent).toContain(target)
      expect(submit.disabled).toBe(false)
      const pick = async (text: string) => {
        await act(async () => destination.click())
        const options = [
          ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
        ].filter((button) => button.textContent?.trim() === text)
        expect(options).toHaveLength(1)
        await act(async () => options[0].click())
      }
      await pick('release')
      await act(async () => track.click())
      expect(destination.textContent).toContain('release')
      expect(branch.checked).toBe(true)
      await act(async () => track.click())
      expect(destination.textContent).toContain('release')
      await pick(target)
      expect(pushSelection).not.toHaveBeenCalled()
      await act(async () => submit.click())
      expect(pushSelection).toHaveBeenCalledOnce()
      expect(pushSelection.mock.calls[0][1]).toMatchObject({
        remote: 'origin',
        force: false,
        branches: [
          {
            local: name,
            remote: name,
            sha: 'b'.repeat(40),
            remoteSha: exists ? 'f'.repeat(40) : null,
            track: true,
          },
        ],
      })
    } finally {
      await act(async () => renderer.unmount())
      host.remove()
      useGit.setState(initial, true)
      useWorkspace.setState(initialWorkspace, true)
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  },
)

it('shows an untracked current branch as mixed and syncs its tracking choice with the destination', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  const initialWorkspace = useWorkspace.getState()
  const root = '/push-tracking-test'
  useGit.setState({ busy: null })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Push tracking', isGitRepo: true }],
    activeRootId: root,
  })
  vi.spyOn(useGit.getState(), 'loadBranches').mockResolvedValue(undefined)
  vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
  const refs: GitRepositoryRefs = {
    head: 'a'.repeat(40),
    current: 'feature',
    tagSnapshot: '',
    remotes: [
      {
        name: 'origin',
        url: '/fetch-only.git',
        push: { urls: ['/first.git', '/second.git'], snapshot: 'frozen-push-targets' },
      },
      { name: 'upstream', url: '/upstream.git' },
    ],
    refs: [
      { name: 'main', kind: 'local', sha: 'a'.repeat(40), upstream: 'origin/main' },
      { name: 'feature', kind: 'local', sha: 'b'.repeat(40), upstream: '' },
      { name: 'foreign', kind: 'local', sha: 'c'.repeat(40), upstream: 'upstream/foreign' },
      { name: 'origin/main', kind: 'remote', sha: 'a'.repeat(40), upstream: '' },
      { name: 'origin/release', kind: 'remote', sha: 'd'.repeat(40), upstream: '' },
    ],
  }
  vi.spyOn(api, 'gitRepositoryRefs').mockResolvedValue(refs)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const pushSelection = vi
    .spyOn(api, 'gitPushSelection')
    .mockResolvedValue({ output: '', trackingError: null })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog root={root} mode="push" onClose={() => {}} onChanged={() => {}} />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(api.gitRepositoryRefs).toHaveBeenCalledOnce()))

    expect(api.gitRepositoryRefs).toHaveBeenCalledWith(root, expect.any(String), true)
    expect(host.textContent).toContain('/first.git')
    expect(host.textContent).toContain('/second.git')
    expect(host.textContent).not.toContain('/fetch-only.git')
    const branch = host.querySelector<HTMLInputElement>('input[aria-label="feature"]')!
    const trackLabel = t('git.repo.trackBranch', { branch: 'feature' })
    const track = host.querySelector<HTMLInputElement>(`input[aria-label="${trackLabel}"]`)!
    const destinationLabel = t('git.repo.destination', { branch: 'feature' })
    expect(branch.checked).toBe(false)
    expect(branch.indeterminate).toBe(true)
    expect(track.checked).toBe(false)
    await act(async () => branch.click())
    expect(branch.checked).toBe(true)
    expect(branch.indeterminate).toBe(false)
    expect(track.checked).toBe(true)
    const destination = () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${destinationLabel}"]`)
    expect(destination()?.querySelector('.text-muted')?.textContent).toBe(
      t('git.repo.newRemoteBranch', { branch: 'feature' }),
    )
    await act(async () => track.click())
    expect(track.checked).toBe(false)
    expect(branch.indeterminate).toBe(true)
    expect(destination()?.textContent).not.toContain('feature')
    await act(async () => branch.click())
    expect(track.checked).toBe(true)
    await act(async () => branch.click())
    expect(branch.checked).toBe(false)
    expect(track.checked).toBe(false)
    expect(destination()?.textContent).not.toContain('feature')
    await act(async () => branch.click())
    expect(track.checked).toBe(true)
    await act(async () => destination()?.click())
    const release = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ].find((button) => button.textContent?.trim() === 'release')!
    await act(async () => release.click())
    expect(destination()?.textContent).toContain('release')
    expect(destination()?.querySelector('.text-muted')).toBeNull()

    const submit = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('git.push'),
    )!
    expect(submit.disabled).toBe(false)
    const forcePush = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.forcePush')}"]`,
    )!
    await act(async () => forcePush.click())
    const forceSubmit = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('git.forcePush'),
    )!
    expect(forceSubmit.querySelector('span')?.title).toBe(t('git.forcePush'))
    expect(forceSubmit.classList.contains('git-button-primary')).toBe(true)
    expect(forceSubmit.classList.contains('git-button-force-push-outline')).toBe(true)
    expect(forceSubmit.classList.contains('git-button-danger')).toBe(false)
    await act(async () => forcePush.click())
    expect(submit.textContent?.trim()).toBe(t('git.push'))
    expect(submit.classList.contains('git-button-primary')).toBe(true)
    await act(async () => submit.click())
    await act(async () => vi.waitFor(() => expect(pushSelection).toHaveBeenCalledOnce()))
    expect(pushSelection.mock.calls[0]?.[1]).toMatchObject({
      expectedUrl: '/fetch-only.git',
      expectedPush: 'frozen-push-targets',
    })
    expect(pushSelection.mock.calls[0]?.[1].branches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ local: 'feature', remote: 'release', track: true }),
      ]),
    )
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    useWorkspace.setState(initialWorkspace, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
