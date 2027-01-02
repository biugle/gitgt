import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UpdatePreparationBlockedError, WorkspaceShell } from './workspace-shell'
import { registerEditor } from './features/editor/guard'
import * as errorLog from './lib/error-log-api'
import { loadRepositoryCatalog } from './repository-copy'
import { clearNotice, currentNotice } from './shared/notice'
import type { Locale } from './shared/locale'
import {
  moveRepository,
  emptyWorkspace,
  forgetRepository,
  type Repository,
  type Workspace,
} from './lib/workspace'
const boundary = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('./lib/api', () => ({
  native: true,
  nativeCall: boundary.call,
  api: {
    syncTabs: async () => {},
    loadPreferences: async () => ({ defaultCloneDirectory: '' }),
    defaultCloneDirectory: async () => '/home/test',
    removeRepository: (root: string, deleteFiles: boolean) =>
      boundary.call('shell_remove_repository', { root, deleteFiles }),
    moveRepository: (root: string, groupId: string, beforeRoot?: string) =>
      boundary.call('shell_move_repository', { root, groupId, beforeRoot }),
    newRepositoryWindow: (root: string) => boundary.call('shell_new_window', { root }),
    newGroupWindow: (groupId: string) => boundary.call('shell_new_window', { groupId }),
  },
}))
const repo = (root: string, groupId = 'default', extra: Partial<Repository> = {}): Repository => ({
  id: root,
  root,
  name: root.slice(1),
  groupId,
  isWorktree: false,
  ...extra,
})
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void
  const promise = new Promise<T>((ok, no) => {
    resolve = ok
    reject = no
  })
  return { promise, resolve, reject }
}
let host: HTMLDivElement, shell: WorkspaceShell, locale: Locale
let saves: Workspace[],
  navigate: ReturnType<typeof vi.fn<(page: import('./lib/navigation').Page) => void>>
const render = () => {
  host.innerHTML = shell.chrome('welcome') + shell.welcome()
  shell.attach(host, 'welcome')
}
const state = (tabs: Repository[], activeGroupId = 'default'): Workspace => ({
  ...emptyWorkspace(),
  groups: [
    { id: 'default', name: '' },
    { id: 'work', name: 'Work' },
    { id: 'other', name: 'Other' },
  ],
  tabs,
  recent: tabs.map((item, index) => ({ ...item, openedAt: index + 1 })),
  activeGroupId,
})
const element = (selector: string) => {
  const found = host.querySelector<HTMLElement>(selector)
  expect(found).not.toBeNull()
  return found!
}
function drag(from: HTMLElement, to: HTMLElement, clientX?: number) {
  const event = new Event('dragstart', { bubbles: true })
  Object.defineProperty(event, 'dataTransfer', { value: { setData: vi.fn(), effectAllowed: '' } })
  from.dispatchEvent(event)
  to.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
  to.dispatchEvent(
    clientX === undefined
      ? new Event('drop', { bubbles: true, cancelable: true })
      : new MouseEvent('drop', { bubbles: true, cancelable: true, clientX }),
  )
}
beforeEach(() => {
  document.body.replaceChildren()
  host = document.createElement('div')
  document.body.append(host)
  saves = []
  navigate = vi.fn()
  boundary.call.mockReset()
  boundary.call.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
    if (command === 'shell_move_repository') {
      const next = moveRepository(
        shell.state,
        String(args?.root),
        String(args?.groupId),
        args?.beforeRoot as string | undefined,
      )
      saves.push(structuredClone(next))
      return next
    }
    if (command === 'git_open_repository')
      return { root: args?.path, name: 'Native name', isWorktree: false }
    if (command === 'shell_remove_repository') {
      const root = String(args?.root)
      return {
        ...shell.state,
        tabs: shell.state.tabs.filter((tab) => tab.root !== root),
        recent: shell.state.recent.filter((item) => item.root !== root),
      }
    }
    if (command === 'git_close_repository' || command === 'git_cancel_clone') return
    if (command === 'append_error_log') return
    if (command === 'project_open_directory' || command === 'git_open_terminal') return
    throw new Error(`Unexpected native call ${command}`)
  })
  locale = 'en'
  shell = new WorkspaceShell({
    locale: () => locale,
    info: () => ({
      name: 'GitGT',
      version: '0.1.0',
      platform: 'macos',
      architecture: 'aarch64',
      debug: true,
      updatesReady: false,
    }),
    render,
    save: async (next) => {
      saves.push(structuredClone(next))
      render()
      return true
    },
    navigate,
  })
})
afterEach(() => {
  shell.dispose()
  const notice = currentNotice()
  if (notice) clearNotice(notice.id)
  host.remove()
  vi.restoreAllMocks()
})
describe('repository shell interactions', () => {
  it('keeps a dirty document mounted across cancelled project switches and tab closures', async () => {
    shell.initialize(state([repo('/one', 'work'), repo('/two')], 'work'))
    shell.activeRoot = '/one'
    const ask = vi.fn().mockResolvedValue(false)
    const release = registerEditor(ask)!
    try {
      await shell.open(repo('/two'))
      await shell.closeTab('/one')
      await shell.closeGroupTabs('work')
      expect(ask).toHaveBeenCalledTimes(3)
      expect(shell.activeRoot).toBe('/one')
      expect(shell.state.activeGroupId).toBe('work')
      expect(shell.state.tabs).toHaveLength(2)
      expect(navigate).not.toHaveBeenCalled()
      expect(saves).toHaveLength(0)
    } finally {
      release()
    }
    await shell.open(repo('/two'))
    expect(shell.activeRoot).toBe('/two')
  })

  it('reconciles a peer removal after the editor releases its document', async () => {
    shell.initialize(state([repo('/one'), repo('/two')]))
    shell.activeRoot = '/one'
    const release = registerEditor(async () => false)!
    try {
      shell.receiveWorkspace(state([repo('/two')]))
      expect(shell.activeRoot).toBe('/one')
      expect(shell.state.tabs).toHaveLength(2)
    } finally {
      release()
    }
    await Promise.resolve()
    expect(shell.activeRoot).toBeNull()
    expect(shell.state.tabs.map(({ root }) => root)).toEqual(['/two'])
  })

  it('manages groups with select-all, clickable names, count tooltips and immediate folder confirmation', async () => {
    shell.initialize(state([repo('/one', 'work'), repo('/two', 'other')]))
    render()
    element('[data-group-management]').click()
    await vi.waitFor(() => expect(document.querySelector('.group-manager-dialog')).not.toBeNull())

    const dialog = document.querySelector<HTMLDialogElement>('.group-manager-dialog')!
    expect(dialog.querySelector('.group-manager-title svg')).not.toBeNull()
    expect(dialog.querySelector('[data-select-all-groups]')?.parentElement).toBe(
      dialog.querySelector('.group-manager-title'),
    )
    expect(dialog.querySelector('.group-manager-toolbar')).toBeNull()
    expect(dialog.querySelector<HTMLButtonElement>('.group-manager-new')?.classList).toContain(
      'secondary',
    )
    const headerActions = dialog.querySelector('.group-manager-header-actions')!
    expect(
      headerActions
        .querySelector('.group-manager-new')
        ?.nextElementSibling?.getAttribute('aria-label'),
    ).toBe('Close')
    const defaultGroup = dialog.querySelector<HTMLInputElement>(
      '[name="selectedGroups"][value="default"]',
    )!
    const selectAll = dialog.querySelector<HTMLButtonElement>('[data-select-all-groups]')!
    expect(defaultGroup.disabled).toBe(true)
    selectAll.click()
    expect(
      [...dialog.querySelectorAll<HTMLInputElement>('[name="selectedGroups"]:checked')].map(
        (input) => input.value,
      ),
    ).toEqual(['work', 'other'])
    expect(selectAll.getAttribute('aria-pressed')).toBe('true')
    expect(
      dialog
        .querySelector('.group-manager-row:nth-child(2) .group-manager-count')
        ?.getAttribute('data-tip'),
    ).toContain('/one')
    expect(
      dialog
        .querySelector('.group-manager-row:nth-child(2) .group-manager-count')
        ?.classList.contains('cursor-pointer'),
    ).toBe(true)
    const workCheckbox = dialog.querySelector<HTMLInputElement>(
      '[name="selectedGroups"][value="work"]',
    )!
    const workName = workCheckbox
      .closest('label')!
      .querySelector<HTMLElement>('.group-manager-name')!
    workName.click()
    expect(
      dialog.querySelector<HTMLInputElement>('[name="selectedGroups"][value="work"]')?.checked,
    ).toBe(false)
    const deleteGroups = dialog.querySelector<HTMLButtonElement>('[data-delete-groups]')!
    expect(deleteGroups.textContent).toBe('Delete (1)')
    expect(deleteGroups.classList).toContain('button')
    expect(deleteGroups.classList).toContain('danger')
    deleteGroups.click()
    await vi.waitFor(() =>
      expect(
        document.querySelector('.repository-dialog input[name="moveToDefault"]'),
      ).not.toBeNull(),
    )

    const confirmation = document.querySelector<HTMLFormElement>('.repository-dialog form')!
    const groupConfirmationRow = confirmation.querySelector<HTMLElement>('.bulk-group-confirm-row')!
    expect(groupConfirmationRow.lastElementChild?.classList).toContain('group-manager-count')
    const move = confirmation.querySelector<HTMLInputElement>('[name="moveToDefault"]')!
    move.checked = false
    move.dispatchEvent(new Event('change', { bubbles: true }))
    const deleteFiles = confirmation.querySelector<HTMLInputElement>('[name="deleteFiles"]')!
    expect(deleteFiles.checked).toBe(false)
    confirmation.querySelector<HTMLElement>('.bulk-delete-files-option span:last-child')!.click()
    await vi.waitFor(() => expect(document.querySelector('.folder-delete-confirm')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.folder-delete-confirm [data-cancel]')!.click()
    await vi.waitFor(() => expect(document.querySelector('.folder-delete-confirm')).toBeNull())
    await vi.waitFor(() => expect(deleteFiles.disabled).toBe(false))
    expect(deleteFiles.checked).toBe(false)
    shell.closeDialog()
  })
  it('restores the most recently opened tab when returning from an empty group', async () => {
    shell.initialize(state([repo('/a-old'), repo('/a-last')]))
    shell.activeRoot = '/a-last'
    host.innerHTML = shell.chrome('repository')
    shell.attach(host, 'repository')

    element('[data-group="other"]').click()
    expect(shell.activeRoot).toBeNull()
    expect(navigate).toHaveBeenCalledWith('welcome')

    host.innerHTML = shell.chrome('welcome') + shell.welcome()
    shell.attach(host, 'welcome')
    element('[data-group="default"]').click()
    await vi.waitFor(() => expect(shell.activeRoot).toBe('/a-last'))
    expect(boundary.call).toHaveBeenCalledWith('git_open_repository', { path: '/a-last' })
  })
  it('keeps a remembered tab selectable after its folder disappeared and returns to Welcome on failure', async () => {
    shell.initialize(state([repo('/gone', 'work')], 'work'))
    render()
    boundary.call.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'git_open_repository' && args?.path === '/gone')
        throw new Error('Repository folder no longer exists')
      if (command === 'git_close_repository') return
      throw new Error(`Unexpected native call ${command}`)
    })

    element('[data-open-tab="/gone"]').click()

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('welcome'))
    expect(shell.activeRoot).toBeNull()
    expect(shell.state.tabs.map((tab) => tab.root)).toEqual(['/gone'])
  })
  it.each([
    ['en', 'git.notRepo', 'Choose a Git working tree'],
    ['en', 'git.spawnFailed', 'Cannot run Git'],
    ['en', 'git.unavailable', 'Cannot run Git'],
    ['en', 'git.worktreeCheckFailed', 'Check folder ownership'],
    ['en', 'git.readTimeout', 'timed out'],
    ['en', 'io.permissionDenied', 'Check folder ownership'],
    ['en', 'io.notFound', 'Choose an existing folder'],
    ['en', 'unknown.code', 'Check folder ownership'],
    ['en', 'message', 'Check folder ownership'],
    ['zh-CN', 'git.notRepo', '请选择 Git 工作目录'],
    ['zh-CN', 'git.unavailable', '无法运行 Git'],
    ['zh-CN', 'git.worktreeCheckFailed', '目录所有者'],
  ] as const)(
    'uses controlled %s copy for %s before mounting Git, without granting or persisting',
    async (language, code, expected) => {
      locale = language
      await loadRepositoryCatalog(locale)
      const raw = 'PRIVATE-ERROR'
      boundary.call.mockRejectedValueOnce({
        code,
        message: raw,
        params: { message: raw, error: raw, path: raw },
      })
      await shell.open(repo('/start'))
      await vi.waitFor(() => expect(currentNotice()?.message).toContain(expected))
      expect(currentNotice()?.message).not.toContain(raw)
      expect(currentNotice()?.kind).toBe('error')
      expect(shell.activeRoot).toBeNull()
      expect(shell.state.tabs).toEqual([])
      expect(navigate).not.toHaveBeenCalled()
      expect(saves).toEqual([])
      const openCalls = boundary.call.mock.calls.filter(
        ([command]) => command === 'git_open_repository',
      ).length
      await shell.open(repo('/start'))
      expect(
        boundary.call.mock.calls.filter(([command]) => command === 'git_open_repository'),
      ).toHaveLength(openCalls + 1)
      expect(shell.activeRoot).toBe('/start')
    },
  )

  it('never serializes unknown IPC objects into shell notices', async () => {
    const payload = { code: 'unknown', params: { path: '/private' } }
    shell.error(payload)
    await vi.waitFor(() => expect(currentNotice()?.message).toBe('Unknown error'))
  })
  it('does not let a delayed failure from a previous open override the current view', async () => {
    const older = deferred<never>()
    boundary.call.mockReturnValueOnce(older.promise)
    const pending = shell.open(repo('/older'))
    await shell.open(repo('/current'))
    older.reject({ code: 'git.notRepo', params: {} })
    await pending
    await vi.dynamicImportSettled()
    expect(currentNotice()).toBeNull()
    expect(shell.activeRoot).toBe('/current')
    expect(saves).toHaveLength(1)
  })
  it('closes tabs to the left in visual pinned order with one state save and retains other groups and recent paths', async () => {
    const tabs = [
      repo('/a'),
      repo('/pin', 'default', { pinned: true, isWorktree: true }),
      repo('/keep'),
      repo('/right'),
      repo('/separate', 'work'),
    ]
    shell.initialize(state(tabs))
    render()
    await shell.open(tabs[2])
    saves = []
    element('[data-tab="/keep"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[data-menu]')].some(
          (button) => button.textContent === 'Close to the left',
        ),
      ).toBe(true),
    )
    ;[...document.querySelectorAll<HTMLButtonElement>('[data-menu]')]
      .find((button) => button.textContent === 'Close to the left')!
      .click()
    await vi.waitFor(() =>
      expect(shell.state.tabs.map((tab) => tab.root)).toEqual(['/keep', '/right', '/separate']),
    )
    await vi.waitFor(() => expect(saves).toHaveLength(1))
    expect(shell.state.recent.map((tab) => tab.root)).toEqual(
      expect.arrayContaining(['/a', '/pin']),
    )
    expect(shell.activeRoot).toBe('/keep')
    expect(
      boundary.call.mock.calls.filter(([command]) => command === 'git_close_repository'),
    ).toHaveLength(2)
    expect(boundary.call.mock.calls.some(([command]) => command === 'git_worktree_remove')).toBe(
      false,
    )
  })
  it('reuses an open canonical grant on tab return and identifies only linked tabs as worktrees', async () => {
    shell.initialize(
      state([repo('/a'), repo('/linked', 'default', { isWorktree: true, parentRoot: '/a' })]),
    )
    render()
    expect(element('[data-tab="/linked"]').dataset.worktree).toBe('true')
    expect(element('[data-tab="/a"]').dataset.worktree).toBe('false')
    await shell.open(repo('/a'))
    await shell.open(repo('/linked', 'default', { isWorktree: true, parentRoot: '/a' }))
    await shell.open(repo('/a'))
    expect(
      boundary.call.mock.calls.filter(([command]) => command === 'git_open_repository'),
    ).toHaveLength(2)
  })
  it('pins tabs and groups on the left, persists them and opens a whole group in one window', async () => {
    shell.initialize(state([repo('/a'), repo('/b')]))
    render()
    element('[data-tab="/b"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu]'))
      .find((el) => el.textContent === 'Pin to left')!
      .click()
    await vi.waitFor(() => expect(shell.state.tabs.find((r) => r.root === '/b')?.pinned).toBe(true))
    expect(element('.repository-tabs .pinned-strip [data-tab]').dataset.tab).toBe('/b')
    await shell.open(repo('/b'))
    expect(shell.state.tabs.find((r) => r.root === '/b')?.pinned).toBe(true)
    element('[data-group="work"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[data-menu]')].some(
          (el) => el.textContent === 'Pin to left',
        ),
      ).toBe(true),
    )
    const groupLabels = [
      ...document.querySelectorAll<HTMLButtonElement>('.repository-menu-items button'),
    ].map((button) => button.textContent?.trim())
    expect(groupLabels.indexOf('Pin to left')).toBeLessThan(groupLabels.indexOf('Move left'))
    Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu]'))
      .find((el) => el.textContent === 'Pin to left')!
      .click()
    await vi.waitFor(() =>
      expect(shell.state.groups.find((g) => g.id === 'work')?.pinned).toBe(true),
    )
    expect(element('.repository-groups .pinned-strip [data-group]').dataset.group).toBe('work')
    boundary.call.mockResolvedValue(undefined)
    element('[data-group="work"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[data-menu]')].some(
          (el) => el.textContent === 'Open in new window',
        ),
      ).toBe(true),
    )
    Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu]'))
      .find((el) => el.textContent === 'Open in new window')!
      .click()
    expect(boundary.call).toHaveBeenCalledWith('shell_new_window', { groupId: 'work' })
  })
  it('defaults group deletion to moving projects and reveals folder deletion only when unchecked', async () => {
    shell.initialize(state([repo('/one', 'work'), repo('/two', 'work')]))
    render()
    element('[data-group="work"]').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    ;[...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]')]
      .find((button) => button.textContent === 'Remove group')!
      .click()
    const form = document.querySelector<HTMLFormElement>('.repository-dialog form')!
    const move = form.querySelector<HTMLInputElement>('[name="moveToDefault"]')!
    const deleteFiles = form.querySelector<HTMLElement>('[data-group-delete-files]')!
    expect(move.checked).toBe(true)
    expect(deleteFiles.hidden).toBe(true)
    move.checked = false
    move.dispatchEvent(new Event('change', { bubbles: true }))
    const deleteToggle = deleteFiles.querySelector<HTMLInputElement>('[name="deleteFiles"]')!
    expect(deleteFiles.hidden).toBe(false)
    expect(deleteToggle.checked).toBe(false)
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(shell.state.groups.some((group) => group.id === 'work')).toBe(false),
    )
    expect(shell.state.tabs).toEqual([])
    expect(shell.state.recent).toEqual([])
    expect(boundary.call).toHaveBeenCalledWith('shell_remove_repository', {
      root: '/one',
      deleteFiles: false,
    })
    expect(boundary.call).toHaveBeenCalledWith('shell_remove_repository', {
      root: '/two',
      deleteFiles: false,
    })
  })
  it('moves projects from a deleted group by default without removing their records', async () => {
    shell.initialize(state([repo('/move-me', 'work')]))
    render()
    element('[data-group="work"]').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    ;[...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]')]
      .find((button) => button.textContent === 'Remove group')!
      .click()
    const form = document.querySelector<HTMLFormElement>('.repository-dialog form')!
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(shell.state.groups.some((group) => group.id === 'work')).toBe(false),
    )
    expect(shell.state.tabs.find((tab) => tab.root === '/move-me')?.groupId).toBe('default')
    expect(shell.state.recent.find((item) => item.root === '/move-me')?.groupId).toBe('default')
    expect(
      boundary.call.mock.calls.some(([command]) => command === 'shell_remove_repository'),
    ).toBe(false)
  })
  it('passes the optional group folder deletion choice to the guarded repository removal', async () => {
    shell.initialize(state([repo('/delete-me', 'work')]))
    render()
    element('[data-group="work"]').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    ;[...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]')]
      .find((button) => button.textContent === 'Remove group')!
      .click()
    const form = document.querySelector<HTMLFormElement>('.repository-dialog form')!
    const move = form.querySelector<HTMLInputElement>('[name="moveToDefault"]')!
    move.checked = false
    move.dispatchEvent(new Event('change', { bubbles: true }))
    const deleteFiles = form.querySelector<HTMLInputElement>('[name="deleteFiles"]')!
    deleteFiles.checked = true
    deleteFiles.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('.folder-delete-confirm')).not.toBeNull())
    const secondConfirmation = document.querySelector<HTMLDialogElement>('.folder-delete-confirm')!
    expect(secondConfirmation.querySelector('.bulk-confirm-list')).toBeNull()
    expect(secondConfirmation.textContent).toContain(
      'If selected, all files, uncommitted changes and Git data are permanently deleted.',
    )
    expect(secondConfirmation.textContent).not.toContain('/delete-me')
    expect(secondConfirmation.textContent).not.toContain('Work')
    secondConfirmation
      .querySelector<HTMLFormElement>('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector('.folder-delete-confirm')).toBeNull())
    await vi.waitFor(() => expect(deleteFiles.disabled).toBe(false))
    expect(deleteFiles.checked).toBe(true)
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(shell.state.groups.some((group) => group.id === 'work')).toBe(false),
    )
    expect(boundary.call).toHaveBeenCalledWith('shell_remove_repository', {
      root: '/delete-me',
      deleteFiles: true,
    })
  })
  it('stops group removal at the first failed project and reports progress and cause', async () => {
    const projects = [repo('/first', 'work'), repo('/blocked', 'work'), repo('/untouched', 'work')]
    shell.initialize(state(projects))
    render()
    boundary.call.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'git_close_repository') return
      if (command !== 'shell_remove_repository')
        throw new Error(`Unexpected native call ${command}`)
      if (args?.root === '/blocked') throw new Error('Worktree is still in use')
      return {
        ...shell.state,
        tabs: shell.state.tabs.filter((tab) => tab.root !== args?.root),
        recent: shell.state.recent.filter((item) => item.root !== args?.root),
      }
    })
    element('[data-group="work"]').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    ;[...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]')]
      .find((button) => button.textContent === 'Remove group')!
      .click()
    const form = document.querySelector<HTMLFormElement>('.repository-dialog form')!
    const move = form.querySelector<HTMLInputElement>('[name="moveToDefault"]')!
    move.checked = false
    move.dispatchEvent(new Event('change', { bubbles: true }))
    const deleteFiles = form.querySelector<HTMLInputElement>('[name="deleteFiles"]')!
    deleteFiles.click()
    await vi.waitFor(() => expect(document.querySelector('.folder-delete-confirm')).not.toBeNull())
    document
      .querySelector<HTMLFormElement>('.folder-delete-confirm form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector('.folder-delete-confirm')).toBeNull())
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(form.querySelector<HTMLElement>('.form-error')?.textContent).toContain('/blocked'),
    )
    expect(form.querySelector('.form-error')?.textContent).toContain('1/3')
    expect(form.querySelector('.form-error')?.textContent).toContain('Worktree is still in use')
    expect(
      boundary.call.mock.calls
        .filter(([command]) => command === 'shell_remove_repository')
        .map(([, args]) => args?.root),
    ).toEqual(['/untouched', '/blocked'])
    expect(shell.state.groups.some((group) => group.id === 'work')).toBe(true)
    expect(shell.state.recent.some((project) => project.root === '/untouched')).toBe(false)
    expect(shell.state.recent.some((project) => project.root === '/first')).toBe(true)
    expect(shell.state.recent.some((project) => project.root === '/blocked')).toBe(true)
  })
  it('copies and opens the context tab project path without switching or reopening repositories', async () => {
    shell.initialize(state([repo('/a spaces'), repo('/b')]))
    shell.activeRoot = '/b'
    render()
    const copy = vi
      .spyOn(await import('./lib/clipboard'), 'writeClipboard')
      .mockResolvedValue(undefined)
    const menu = async () => {
      element('[data-tab="/a spaces"]').dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true }),
      )
      await vi.waitFor(() =>
        expect(
          [...document.querySelectorAll('[data-menu]')].some(
            (node) => node.textContent === 'Copy project path',
          ),
        ).toBe(true),
      )
    }
    const click = (label: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('[data-menu]')]
        .find((node) => node.textContent === label)!
        .click()
    await menu()
    click('Copy project name')
    expect(copy).toHaveBeenCalledWith('a spaces')
    await menu()
    click('Copy project path')
    expect(copy).toHaveBeenCalledWith('/a spaces')
    await menu()
    click('Open project folder')
    expect(boundary.call).toHaveBeenCalledWith('project_open_directory', { root: '/a spaces' })
    await menu()
    click('Open terminal')
    expect(boundary.call).toHaveBeenCalledWith('git_open_terminal', { root: '/a spaces' })
    expect(boundary.call.mock.calls.some(([command]) => command === 'git_open_repository')).toBe(
      false,
    )
    expect(shell.activeRoot).toBe('/b')
  })
  it('keeps project tab actions grouped and colors open, move-group, close and delete actions by role', async () => {
    shell.initialize(state([repo('/a'), repo('/b')]))
    render()
    element('[data-tab="/a"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())

    const buttons = [
      ...document.querySelectorAll<HTMLButtonElement>('.repository-menu-items button'),
    ]
    const labels = buttons.map((button) => button.textContent?.trim())
    expect(labels).toEqual([
      'Pin to left',
      'Move left',
      'Move right',
      'Open in new window',
      'Open project folder',
      'Open terminal',
      'Copy project name',
      'Copy project path',
      'Rename',
      'Move to group',
      'Close others',
      'Close to the left',
      'Close to the right',
      'Delete project',
    ])
    expect(labels).not.toContain('Open')
    expect(labels).not.toContain('Close tab')
    for (const label of ['Open in new window', 'Open project folder', 'Open terminal']) {
      expect(buttons.find((button) => button.textContent?.trim() === label)?.classList).toContain(
        'emphasis-accent',
      )
    }
    expect(
      buttons.find((button) => button.textContent?.trim() === 'Move to group')?.classList,
    ).toContain('emphasis-warning')
    for (const label of [
      'Close others',
      'Close to the left',
      'Close to the right',
      'Delete project',
    ]) {
      expect(buttons.find((button) => button.textContent?.trim() === label)?.classList).toContain(
        'danger',
      )
    }
    expect(labels.at(-1)).toBe('Delete project')
  })
  it('preserves exact user casing when renaming a project tab', async () => {
    shell.initialize(state([repo('/a')]))
    render()
    element('[data-tab="/a"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    ;[...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]')]
      .find((button) => button.textContent?.trim() === 'Rename')!
      .click()
    await vi.waitFor(() => expect(document.querySelector('.repository-dialog form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('.repository-dialog form')!
    const input = form.querySelector<HTMLInputElement>('input[name="name"]')!
    expect(input.getAttribute('autocapitalize')).toBe('none')
    expect(input.getAttribute('autocorrect')).toBe('off')
    input.value = 'mIXed Repo'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(shell.state.tabs[0]?.name).toBe('mIXed Repo'))
    expect(shell.state.recent[0]?.name).toBe('mIXed Repo')
  })
  it('preserves exact user casing when renaming a group', async () => {
    shell.initialize(state([repo('/a', 'work')]))
    render()
    element('[data-group="work"]').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    ;[...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]')]
      .find((button) => button.textContent?.trim() === 'Rename')!
      .click()
    await vi.waitFor(() => expect(document.querySelector('.repository-dialog form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('.repository-dialog form')!
    const input = form.querySelector<HTMLInputElement>('input[name="name"]')!
    expect(input.getAttribute('autocapitalize')).toBe('none')
    expect(input.getAttribute('autocorrect')).toBe('off')
    input.value = 'mIXed Group'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(shell.state.groups.find((group) => group.id === 'work')?.name).toBe('mIXed Group'),
    )
  })
  it('preserves exact user casing when creating a group', async () => {
    shell.initialize(state([]))
    render()
    element('.repository-groups .tab-strip').dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true, cancelable: true }),
    )
    await vi.waitFor(() => expect(document.querySelector('.repository-dialog form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('.repository-dialog form')!
    const input = form.querySelector<HTMLInputElement>('input[name="name"]')!
    expect(input.getAttribute('autocapitalize')).toBe('none')
    expect(input.getAttribute('autocorrect')).toBe('off')
    expect(input.getAttribute('spellcheck')).toBe('false')
    input.value = 'mIXed Group'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => {
      const created = shell.state.groups.find((group) => group.id === shell.state.activeGroupId)
      expect(created?.name).toBe('mIXed Group')
    })
  })
  it('moves project tabs left and right within their group without changing group membership', async () => {
    shell.initialize(state([repo('/a'), repo('/b'), repo('/c')]))
    render()
    const openMenu = async () => {
      element('[data-tab="/b"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
      await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
      return [...document.querySelectorAll<HTMLButtonElement>('.repository-menu-items button')]
    }

    let buttons = await openMenu()
    expect(buttons.find((button) => button.textContent?.trim() === 'Move left')?.disabled).toBe(
      false,
    )
    await act(async () =>
      buttons.find((button) => button.textContent?.trim() === 'Move left')!.click(),
    )
    await vi.waitFor(() =>
      expect(shell.state.tabs.map((tab) => tab.id)).toEqual(['/b', '/a', '/c']),
    )
    expect(shell.state.tabs.every((tab) => tab.groupId === 'default')).toBe(true)
    expect(boundary.call.mock.calls.some(([command]) => command === 'shell_move_repository')).toBe(
      false,
    )

    buttons = await openMenu()
    await act(async () =>
      buttons.find((button) => button.textContent?.trim() === 'Move right')!.click(),
    )
    await vi.waitFor(() =>
      expect(shell.state.tabs.map((tab) => tab.id)).toEqual(['/a', '/b', '/c']),
    )
    expect(shell.state.tabs.every((tab) => tab.groupId === 'default')).toBe(true)
  })
  it('opens the add menu on a blank group strip context menu', async () => {
    shell.initialize(state([repo('/a')]))
    render()
    const blank = element('.repository-groups .tab-strip')
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 70,
      clientY: 12,
    })
    blank.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    expect(document.querySelector('.repository-menu')?.textContent).toContain('New group')
  })
  it('opens the group editor on a blank group strip double click', async () => {
    shell.initialize(state([repo('/a')]))
    render()
    element('.repository-groups .tab-strip').dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        cancelable: true,
        clientX: 70,
        clientY: 12,
      }),
    )
    await vi.waitFor(() =>
      expect(document.querySelector('dialog input[name="name"]')).not.toBeNull(),
    )
    expect(document.querySelector('dialog')?.getAttribute('aria-label')).toBe('New group')
    expect(element('.repository-group-name').textContent).toBe('Default')
    const input = document.querySelector<HTMLInputElement>('dialog input[name="name"]')!
    expect(input.getAttribute('autocapitalize')).toBe('none')
    expect(input.getAttribute('autocorrect')).toBe('off')
    input.value = 'MiXeD Team'
    await act(async () =>
      document
        .querySelector<HTMLFormElement>('dialog form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    )
    await vi.waitFor(() =>
      expect(shell.state.groups.some((group) => group.name === 'MiXeD Team')).toBe(true),
    )
  })
  it('logs caught shell operation errors for the local error log', () => {
    const captured = vi.spyOn(errorLog, 'recordCapturedError').mockImplementation(() => {})
    const failure = new Error('project operation failed')
    shell.error(failure)
    expect(captured).toHaveBeenCalledWith(
      failure,
      'workspace-operation',
      'project operation failed',
    )
  })
  it.each(['contextmenu', 'dblclick'])(
    'opens the repository add menu from a blank tab strip via %s',
    async (eventType) => {
      shell.initialize(state([repo('/a')]))
      render()
      const blank = element('.repository-tabs .tab-strip')
      const event = new MouseEvent(eventType, {
        bubbles: true,
        cancelable: true,
        clientX: 70,
        clientY: 46,
      })
      blank.dispatchEvent(event)
      if (eventType === 'contextmenu') expect(event.defaultPrevented).toBe(true)
      await vi.waitFor(() =>
        expect(
          [...document.querySelectorAll<HTMLButtonElement>('[data-menu]')].some(
            (button) => button.textContent === 'Open local repository',
          ),
        ).toBe(true),
      )
    },
  )
  it('shows a dashed source placeholder and removes it on cancelled drag', () => {
    shell.initialize(state([repo('/a')]))
    render()
    const el = element('[data-tab="/a"]')
    el.dispatchEvent(new Event('dragstart', { bubbles: true }))
    expect(el.dataset.dragSource).toBe('true')
    el.dispatchEvent(new Event('dragend', { bubbles: true }))
    expect(el.dataset.dragSource).toBeUndefined()
    expect(saves).toHaveLength(0)
  })
  it('moves the active tab across groups through drag and follows its new group', async () => {
    shell.initialize(state([repo('/a'), repo('/b')]))
    shell.activeRoot = '/a'
    render()
    drag(element('[data-tab="/a"]'), element('[data-group="work"]'))
    await vi.waitFor(() => expect(saves).toHaveLength(1))
    expect(shell.state.tabs.find((item) => item.root === '/a')?.groupId).toBe('work')
    expect(shell.state.activeGroupId).toBe('work')
    expect(shell.state.recent.find((item) => item.root === '/a')?.groupId).toBe('work')
    expect(host.querySelector('[data-open-tab="/a"]')).not.toBeNull()
    expect(boundary.call.mock.calls.some(([command]) => command === 'shell_move_repository')).toBe(
      false,
    )
  })
  it('ignores a group drop target removed after the tab strip was rendered', () => {
    shell.initialize(state([repo('/a')]))
    render()
    shell.state.groups = shell.state.groups.filter((group) => group.id !== 'work')

    drag(element('[data-tab="/a"]'), element('[data-group="work"]'))

    expect(shell.state.tabs[0]?.groupId).toBe('default')
    expect(boundary.call.mock.calls.some(([command]) => command === 'shell_move_repository')).toBe(
      false,
    )
    expect(saves).toHaveLength(0)
  })
  it('ignores a stale cross-group project-tab target instead of moving the project', () => {
    shell.initialize(state([repo('/a'), repo('/b')]))
    render()
    shell.receiveWorkspace(state([repo('/a', 'work'), repo('/b')]))

    drag(element('[data-tab="/b"]'), element('[data-tab="/a"]'))

    expect(shell.state.tabs.find((tab) => tab.id === '/b')?.groupId).toBe('default')
    expect(boundary.call.mock.calls.some(([command]) => command === 'shell_move_repository')).toBe(
      false,
    )
    expect(saves).toHaveLength(0)
  })
  it('reorders tabs within a group and reorders the two-level group row', async () => {
    shell.initialize(state([repo('/a'), repo('/b'), repo('/c')]))
    render()
    drag(element('[data-tab="/c"]'), element('[data-tab="/a"]'))
    await vi.waitFor(() => expect(saves).toHaveLength(1))
    expect(shell.state.tabs.map((item) => item.root)).toEqual(['/c', '/a', '/b'])
    expect(boundary.call.mock.calls.some(([command]) => command === 'shell_move_repository')).toBe(
      false,
    )
    drag(element('[data-group="other"]'), element('[data-group="work"]'))
    await vi.waitFor(() => expect(saves).toHaveLength(2))
    expect(shell.state.groups.map((group) => group.id)).toEqual(['default', 'other', 'work'])
    expect(shell.state.activeGroupId).toBe('default')
  })
  it('inserts tabs and groups on either side of the drop target without changing pinning or other groups', async () => {
    shell.initialize(
      state([
        repo('/p', 'default', { pinned: true }),
        repo('/a'),
        repo('/b'),
        repo('/c'),
        repo('/elsewhere', 'work'),
      ]),
    )
    render()
    const bounds = { left: 100, width: 100 } as DOMRect
    vi.spyOn(element('[data-tab="/c"]'), 'getBoundingClientRect').mockReturnValue(bounds)
    drag(element('[data-tab="/a"]'), element('[data-tab="/c"]'), 175)
    await vi.waitFor(() => expect(saves).toHaveLength(1))
    expect(
      shell.state.tabs.filter((tab) => tab.groupId === 'default').map((tab) => tab.id),
    ).toEqual(['/p', '/b', '/c', '/a'])
    expect(shell.state.tabs.find((tab) => tab.id === '/p')?.pinned).toBe(true)
    expect(shell.state.tabs.find((tab) => tab.id === '/elsewhere')?.groupId).toBe('work')
    vi.spyOn(element('[data-tab="/b"]'), 'getBoundingClientRect').mockReturnValue(bounds)
    drag(element('[data-tab="/a"]'), element('[data-tab="/b"]'), 125)
    await vi.waitFor(() => expect(saves).toHaveLength(2))
    expect(
      shell.state.tabs.filter((tab) => tab.groupId === 'default').map((tab) => tab.id),
    ).toEqual(['/p', '/a', '/b', '/c'])
    vi.spyOn(element('[data-group="other"]'), 'getBoundingClientRect').mockReturnValue(bounds)
    drag(element('[data-group="work"]'), element('[data-group="other"]'), 175)
    await vi.waitFor(() => expect(saves).toHaveLength(3))
    expect(shell.state.groups.map((group) => group.id)).toEqual(['default', 'other', 'work'])
    vi.spyOn(element('[data-group="other"]'), 'getBoundingClientRect').mockReturnValue(bounds)
    drag(element('[data-group="work"]'), element('[data-group="other"]'), 125)
    await vi.waitFor(() => expect(saves).toHaveLength(4))
    expect(shell.state.groups.map((group) => group.id)).toEqual(['default', 'work', 'other'])
  })
  it('keeps a group in place when dropped onto itself', async () => {
    shell.initialize(state([repo('/a')]))
    render()
    drag(element('[data-group="default"]'), element('[data-group="default"]'))
    await Promise.resolve()
    expect(shell.state.groups.map((group) => group.id)).toEqual(['default', 'work', 'other'])
  })
  it('clears cancelled group drags before another drop', () => {
    shell.initialize(state([repo('/a')]))
    render()
    const group = element('[data-group="default"]')
    group.dispatchEvent(new Event('dragstart', { bubbles: true }))
    group.dispatchEvent(new Event('dragend', { bubbles: true }))
    element('[data-group="other"]').dispatchEvent(
      new Event('drop', { bubbles: true, cancelable: true }),
    )
    expect(shell.state.groups.map((item) => item.id)).toEqual(['default', 'work', 'other'])
    expect(saves).toEqual([])
  })
  it('opens anchored menus with keyboard navigation and dismisses them on outside interaction', async () => {
    shell.initialize(state([repo('/a')]))
    render()
    element('[data-tab="/a"]').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: 90, clientY: 150 }),
    )
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    const menu = document.querySelector<HTMLElement>('.repository-menu')!
    expect(menu.getAttribute('role')).toBe('menu')
    expect(menu.style.left).toBe('90px')
    const first = document.activeElement
    menu.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    )
    expect(document.activeElement).not.toBe(first)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(document.querySelector('.repository-menu')).toBeNull()
  })
  it('deletes an open worktree after confirmation and removes its tab and recent records', async () => {
    const parent = repo('/parent'),
      parallel = repo('/parallel', 'default', { isWorktree: true, parentRoot: '/parent' })
    shell.initialize(state([parent, parallel]))
    shell.activeRoot = parent.root
    render()
    boundary.call.mockImplementation(async (command: string) => {
      if (command === 'git_worktree_list')
        return [
          { path: '/parent', head: 'a', branch: 'main', isMain: true },
          { path: '/parallel', head: 'b', branch: 'feature' },
        ]
      if (command === 'git_close_repository') return
      if (command === 'git_worktree_remove') return
      throw new Error(`Unexpected ${command}`)
    })
    shell.handleMenu('shell:worktree')
    await vi.waitFor(() => expect(document.querySelector('[data-menu="2"]')).not.toBeNull())
    document
      .querySelector('[data-menu="2"]')!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    const remove = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.repository-menu button'),
    ).find((button) => button.textContent?.startsWith('Delete'))!
    expect(remove.disabled).toBe(false)
    expect(remove.classList.contains('danger')).toBe(true)
    const forceRemove = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.repository-menu button'),
    ).find((button) => button.textContent?.startsWith('Force delete'))!
    expect(forceRemove.classList.contains('danger')).toBe(true)
    remove.click()
    const dialog = document.querySelector<HTMLDialogElement>('.repository-dialog')!
    expect(dialog.textContent).toContain('Its project tab and recent entry will also be removed.')
    dialog
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(shell.state.tabs.some((item) => item.root === '/parallel')).toBe(false),
    )
    await vi.waitFor(() =>
      expect(shell.state.recent.some((item) => item.root === '/parallel')).toBe(false),
    )
    expect(shell.state.recent.some((item) => item.root === '/parallel')).toBe(false)
    expect(boundary.call).toHaveBeenCalledWith('git_close_repository', { root: '/parallel' })
    expect(boundary.call).toHaveBeenCalledWith('git_worktree_remove', {
      root: '/parent',
      path: '/parallel',
      force: false,
      expectedHead: 'b',
    })
    expect(
      boundary.call.mock.calls.some(([command]) => command === 'shell_remove_repository'),
    ).toBe(false)
  })
  it('closes an inactive restored tab once and releases its native grant without switching repositories', async () => {
    shell.initialize(state([repo('/active'), repo('/restored', 'work')]))
    shell.activeRoot = '/active'
    render()
    await Promise.all([shell.closeTab('/restored'), shell.closeTab('/restored')])
    expect(
      boundary.call.mock.calls.filter(
        ([command, args]) => command === 'git_close_repository' && args.root === '/restored',
      ),
    ).toHaveLength(1)
    expect(shell.state.tabs.map((item) => item.root)).toEqual(['/active'])
    expect(shell.state.recent.some((item) => item.root === '/restored')).toBe(true)
    expect(shell.activeRoot).toBe('/active')
    expect(navigate).not.toHaveBeenCalled()
  })
  it.each(['tab', 'group', 'others', 'project'])(
    'persists the closed tabs when the replacement folder is missing (%s)',
    async (action) => {
      const group = action === 'group' ? 'work' : 'default'
      shell.initialize(state([repo('/gone'), repo('/active', group)], group))
      shell.activeRoot = '/active'
      render()
      boundary.call.mockImplementation(async (command: string) => {
        if (command === 'git_open_repository') throw new Error('Missing working tree')
        if (command === 'shell_remove_repository') throw new Error('Project still in use')
      })

      if (action === 'tab') await shell.closeTab('/active')
      else if (action === 'group') await shell.closeGroupTabs(group)
      else {
        const target = action === 'others' ? '/gone' : '/active'
        const label = action === 'others' ? 'Close others' : 'Delete project'
        element(`[data-tab="${target}"]`).dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true }),
        )
        await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
        Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu]'))
          .find((button) => button.textContent === label)!
          .click()
        if (action === 'project') {
          await vi.waitFor(() =>
            expect(document.querySelector('[name="deleteFiles"]')).not.toBeNull(),
          )
          document
            .querySelector<HTMLFormElement>('.repository-dialog form')!
            .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
          await vi.waitFor(() =>
            expect(document.querySelector('.form-error')?.textContent).toContain(
              'Project still in use',
            ),
          )
        }
      }

      await vi.waitFor(() => expect(saves).toHaveLength(1))
      expect(saves[0].tabs.map((tab) => tab.root)).toEqual(['/gone'])
      expect(saves[0].recent.map((tab) => tab.root)).toEqual(['/active', '/gone'])
      expect(saves[0].activeGroupId).toBe('default')
      expect(shell.activeRoot).toBeNull()
      expect(navigate).toHaveBeenLastCalledWith('welcome')
      expect(boundary.call).toHaveBeenCalledWith('git_open_repository', { path: '/gone' })
    },
  )
  it.each(['before', 'during'])(
    'keeps an explicit selection pending %s the active tab release',
    async (when) => {
      const release = deferred<void>()
      const selection = deferred<Repository>()
      const selected = repo('/selected', 'work')
      shell.initialize(state([repo('/fallback'), repo('/closing'), selected]))
      shell.activeRoot = '/closing'
      boundary.call.mockImplementation(async (command: string, args: Record<string, unknown>) => {
        if (command === 'git_close_repository') return release.promise
        if (command === 'git_open_repository')
          return args.path === selected.root ? selection.promise : repo('/fallback')
      })

      let opening = when === 'before' ? shell.open(selected) : undefined
      const closing = shell.closeTab('/closing')
      await vi.waitFor(() =>
        expect(boundary.call).toHaveBeenCalledWith('git_close_repository', { root: '/closing' }),
      )
      opening ??= shell.open(selected)
      release.resolve()
      await closing
      expect(saves[0].tabs.map((tab) => tab.root)).toEqual(['/fallback', '/selected'])
      expect(boundary.call).not.toHaveBeenCalledWith('git_open_repository', { path: '/fallback' })
      selection.resolve(selected)
      await opening
      expect(shell.activeRoot).toBe('/selected')
      expect(saves.at(-1)?.activeGroupId).toBe('work')
      expect(navigate.mock.calls).toEqual([['repository']])
    },
  )
  it('saves the removal and automatic selection together when the replacement opens', async () => {
    shell.initialize(state([repo('/older'), repo('/next'), repo('/closing')]))
    shell.activeRoot = '/closing'
    await shell.closeTab('/closing')
    expect(saves).toHaveLength(1)
    expect(saves[0].tabs.map((tab) => tab.root)).toEqual(['/older', '/next'])
    expect(saves[0].recent[0].root).toBe('/next')
    expect(shell.activeRoot).toBe('/next')
  })
  it('does not let a late replacement open take over a newly selected empty group', async () => {
    const next = deferred<Repository>()
    shell.initialize(state([repo('/next'), repo('/closing')]))
    shell.activeRoot = '/closing'
    render()
    boundary.call.mockImplementation(async (command: string) => {
      if (command === 'git_open_repository') return next.promise
    })
    const closing = shell.closeTab('/closing')
    await vi.waitFor(() =>
      expect(boundary.call).toHaveBeenCalledWith('git_open_repository', { path: '/next' }),
    )
    element('[data-group="other"]').click()
    next.resolve(repo('/next'))
    await closing
    expect(shell.activeRoot).toBeNull()
    expect(navigate).not.toHaveBeenCalledWith('repository')
    expect(saves.at(-1)?.activeGroupId).toBe('other')
    expect(saves.at(-1)?.tabs.map((tab) => tab.root)).toEqual(['/next'])
  })
  it('returns to welcome when another window removes the active worktree', async () => {
    const linked = repo('/linked', 'work', { isWorktree: true, parentRoot: '/parent' })
    shell.initialize(state([repo('/parent'), linked]))
    await shell.open(linked)
    shell.receiveWorkspace(forgetRepository(shell.state, linked.root))
    expect(shell.activeRoot).toBeNull()
    expect(navigate).toHaveBeenLastCalledWith('welcome')
    expect(shell.state.tabs.map((item) => item.root)).toEqual(['/parent'])
    expect(shell.state.recent.some((item) => item.root === linked.root)).toBe(false)
  })
  it('releases an inactive tab and Git grant when another window deletes its worktree', async () => {
    const active = repo('/active')
    const linked = repo('/linked', 'work', { isWorktree: true, parentRoot: '/parent' })
    shell.initialize(state([active, linked]))
    await shell.open(linked)
    await shell.open(active)

    shell.receiveWorkspace(forgetRepository(shell.state, linked.root))

    await vi.waitFor(() =>
      expect(boundary.call).toHaveBeenCalledWith('git_close_repository', { root: linked.root }),
    )
    expect(shell.state.tabs.map((item) => item.root)).toEqual([active.root])
    expect(shell.activeRoot).toBe(active.root)
    expect(navigate).not.toHaveBeenCalledWith('welcome')
  })
  it('keeps the latest open request when native replies arrive in reverse order', async () => {
    const first = deferred<{ root: string; name: string; isWorktree: boolean }>(),
      second = deferred<{ root: string; name: string; isWorktree: boolean }>()
    shell.initialize(state([]))
    boundary.call.mockImplementation((command: string, args: Record<string, unknown>) =>
      command === 'git_open_repository'
        ? args.path === '/first'
          ? first.promise
          : second.promise
        : Promise.resolve(),
    )
    const openFirst = shell.open({ root: '/first', groupId: 'default' }),
      openSecond = shell.open({ root: '/second', groupId: 'work' })
    second.resolve({ root: '/second', name: 'Second', isWorktree: false })
    await openSecond
    first.resolve({ root: '/first', name: 'First', isWorktree: false })
    await openFirst
    expect(shell.activeRoot).toBe('/second')
    expect(shell.state.activeGroupId).toBe('work')
    expect(shell.state.tabs.map((item) => item.root)).toEqual(['/second'])
    expect(navigate.mock.calls).toEqual([['repository']])
    expect(boundary.call).toHaveBeenCalledWith('git_close_repository', { root: '/first' })
  })
  it('keeps a newer tab selection while closing other tabs finishes asynchronously', async () => {
    const close = deferred<void>()
    shell.initialize(state([repo('/keep'), repo('/closing'), repo('/third', 'work')]))
    shell.activeRoot = '/closing'
    render()
    boundary.call.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'git_close_repository' && args?.root === '/closing') return close.promise
      if (command === 'git_open_repository')
        return { root: args?.path, name: 'Third', isWorktree: false }
    })
    element('[data-tab="/keep"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu]'))
      .find((button) => button.textContent === 'Close others')!
      .click()
    await vi.waitFor(() =>
      expect(boundary.call).toHaveBeenCalledWith('git_close_repository', { root: '/closing' }),
    )
    await shell.open({ root: '/third', groupId: 'work' })
    close.resolve()
    await vi.waitFor(() => expect(saves.length).toBeGreaterThan(1))
    expect(shell.activeRoot).toBe('/third')
  })
  it('waits only for a same-root tab release before reopening its native grant', async () => {
    const close = deferred<void>()
    shell.initialize(state([repo('/closing'), repo('/other')]))
    shell.activeRoot = '/other'
    boundary.call.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'git_close_repository') return close.promise
      if (command === 'git_open_repository')
        return { root: args?.path, name: 'Repo', isWorktree: false }
    })
    const released = shell.closeTab('/closing')
    await vi.waitFor(() =>
      expect(boundary.call).toHaveBeenCalledWith('git_close_repository', { root: '/closing' }),
    )
    const reopened = shell.open({ root: '/closing', groupId: 'default' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(boundary.call.mock.calls.some(([command]) => command === 'git_open_repository')).toBe(
      false,
    )
    close.resolve()
    await Promise.all([released, reopened])
    expect(shell.activeRoot).toBe('/closing')
    expect(boundary.call).toHaveBeenCalledWith('git_open_repository', { path: '/closing' })
  })
  it('reopens a closed worktree from its parent list with its custom name and group', async () => {
    const parent = repo('/parent'),
      worktree = repo('/parallel', 'work', {
        name: 'Focused patch',
        isWorktree: true,
        parentRoot: '/parent',
      }),
      initial = state([parent])
    initial.recent.push({ ...worktree, openedAt: 10 })
    shell.initialize(initial)
    shell.activeRoot = '/parent'
    render()
    boundary.call.mockImplementation(async (command: string, args: Record<string, unknown>) => {
      if (command === 'git_worktree_list')
        return [
          { path: '/parent', head: 'a', branch: 'main', isMain: true },
          { path: '/parallel', name: 'Native worktree', head: 'a', branch: 'feature' },
        ]
      if (command === 'git_open_repository')
        return { root: args.path, name: 'Native worktree', isWorktree: true, parentRoot: '/parent' }
      if (command === 'git_close_repository') return
      throw new Error(`Unexpected ${command}`)
    })
    const reopen = async () => {
      shell.activeRoot = '/parent'
      shell.handleMenu('shell:worktree')
      await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
      Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu]'))
        .find((button) => button.textContent?.includes('/parallel'))!
        .click()
      await vi.waitFor(() => expect(shell.activeRoot).toBe('/parallel'))
      expect(shell.state.tabs.find((item) => item.root === '/parallel')).toMatchObject({
        name: 'Focused patch',
        groupId: 'work',
        parentRoot: '/parent',
        isWorktree: true,
      })
      expect(shell.state.activeGroupId).toBe('work')
    }
    await reopen()
    await shell.closeTab(shell.state.tabs.find((item) => item.root === '/parallel')!.id)
    expect(shell.state.recent.find((item) => item.root === '/parallel')?.name).toBe('Focused patch')
    await reopen()
  })
  it('cancels the clone request and the current branch discovery when its dialog closes', async () => {
    const clone = deferred<{ root: string; name: string; isWorktree: boolean }>(),
      branchReads: {
        promise: Promise<string[]>
        resolve: (value: string[]) => void
        reject: (error: unknown) => void
      }[] = []
    boundary.call.mockImplementation((command: string) => {
      if (command === 'git_clone_branches') {
        const pending = deferred<string[]>()
        branchReads.push(pending)
        return pending.promise
      }
      if (command === 'git_clone_repository') return clone.promise
      if (command === 'git_cancel_clone') return Promise.resolve()
      throw new Error(`Unexpected ${command}`)
    })
    shell.handleMenu('shell:clone')
    await vi.waitFor(() => expect(document.querySelector('dialog form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('dialog form')!,
      url = form.elements.namedItem('url') as HTMLInputElement
    url.value = 'https://example.test/first.git'
    url.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(branchReads).toHaveLength(1))
    url.value = 'https://example.test/second.git'
    url.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(branchReads).toHaveLength(2))
    branchReads[1].resolve(['main'])
    await vi.waitFor(() =>
      expect((form.elements.namedItem('destination') as HTMLInputElement).disabled).toBe(false),
    )
    ;(form.elements.namedItem('destination') as HTMLInputElement).value = '/clone'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(boundary.call.mock.calls.some(([command]) => command === 'git_clone_repository')).toBe(
        true,
      ),
    )
    const branchIds = boundary.call.mock.calls
        .filter(([command]) => command === 'git_clone_branches')
        .map(([, args]) => args.requestId),
      cloneId = boundary.call.mock.calls.find(
        ([command]) => command === 'git_clone_repository',
      )?.[1].requestId
    expect(new Set([...branchIds, cloneId]).size).toBe(3)
    form.querySelector<HTMLButtonElement>('[data-cancel]')!.click()
    for (const requestId of [...branchIds, cloneId])
      expect(boundary.call).toHaveBeenCalledWith('git_cancel_clone', { requestId })
    expect(document.querySelector('dialog')).toBeNull()
    clone.reject(new Error('cancelled'))
    for (const pending of branchReads) pending.reject(new Error('cancelled'))
    await Promise.resolve()
    await Promise.resolve()
    expect(shell.state.tabs).toEqual([])
    expect(navigate).not.toHaveBeenCalled()
  })
  it('does not reopen a repository when a cancelled clone finishes late', async () => {
    const clone = deferred<{ root: string; name: string; isWorktree: boolean }>()
    boundary.call.mockImplementation((command: string, args?: Record<string, unknown>) => {
      if (command === 'git_clone_branches') return Promise.resolve(['main'])
      if (command === 'git_clone_repository') return clone.promise
      if (command === 'git_cancel_clone') return Promise.resolve()
      if (command === 'git_open_repository')
        return Promise.resolve({ root: args?.path, name: 'Late clone', isWorktree: false })
      throw new Error(`Unexpected ${command}`)
    })
    shell.handleMenu('shell:clone')
    await vi.waitFor(() => expect(document.querySelector('dialog form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('dialog form')!
    ;(form.elements.namedItem('url') as HTMLInputElement).value = 'https://example.test/late.git'
    ;(form.elements.namedItem('url') as HTMLInputElement).dispatchEvent(new Event('input'))
    await vi.waitFor(() =>
      expect((form.elements.namedItem('destination') as HTMLInputElement).disabled).toBe(false),
    )
    ;(form.elements.namedItem('destination') as HTMLInputElement).value = '/late'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(boundary.call.mock.calls.some(([command]) => command === 'git_clone_repository')).toBe(
        true,
      ),
    )
    form.querySelector<HTMLButtonElement>('[data-cancel]')!.click()
    clone.resolve({ root: '/late', name: 'Late clone', isWorktree: false })
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(boundary.call.mock.calls.some(([command]) => command === 'git_open_repository')).toBe(
      false,
    )
    expect(shell.state.tabs).toEqual([])
    expect(navigate).not.toHaveBeenCalled()
  })
  it('preserves exact casing in a clone name and selected branch', async () => {
    const cloneRequests: Record<string, unknown>[] = []
    boundary.call.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'git_clone_branches') return ['main', 'Feature/APIv2']
      if (command === 'git_clone_repository') {
        cloneRequests.push(args ?? {})
        return { root: '/mixed-clone', name: 'Native', isWorktree: false }
      }
      if (command === 'git_open_repository')
        return { root: args?.path, name: 'Native', isWorktree: false }
      if (command === 'git_close_repository' || command === 'git_cancel_clone') return
      throw new Error(`Unexpected ${command}`)
    })
    shell.handleMenu('shell:clone')
    await vi.waitFor(() => expect(document.querySelector('dialog form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('dialog form')!
    const url = form.elements.namedItem('url') as HTMLInputElement
    const name = form.elements.namedItem('name') as HTMLInputElement
    const branch = form.elements.namedItem('branch') as HTMLInputElement
    expect(name.getAttribute('autocapitalize')).toBe('none')
    expect(name.getAttribute('autocorrect')).toBe('off')
    expect(branch.getAttribute('autocapitalize')).toBe('none')
    expect(branch.getAttribute('autocorrect')).toBe('off')
    url.value = 'https://example.test/MiXeDRepo.git'
    url.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(name.disabled).toBe(false))
    name.value = 'mIxEd Repo'
    name.dispatchEvent(new Event('input'))
    branch.value = 'Feature/APIv2'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(shell.state.tabs.find((tab) => tab.root === '/mixed-clone')).toBeTruthy(),
    )

    expect(cloneRequests).toHaveLength(1)
    expect(cloneRequests[0]).toMatchObject({ branch: 'Feature/APIv2' })
    expect(shell.state.tabs.find((tab) => tab.root === '/mixed-clone')?.name).toBe('mIxEd Repo')
  })
  it('retains a custom worktree display name when its destination has a different basename', async () => {
    const parent = repo('/parent')
    shell.initialize(state([parent]))
    shell.activeRoot = '/parent'
    render()
    boundary.call.mockImplementation(async (command: string, args: Record<string, unknown>) => {
      if (command === 'git_worktree_list')
        return [{ path: '/parent', isMain: true, head: 'a', branch: 'main' }]
      if (command === 'git_worktree_create')
        return {
          path: '/destination-folder',
          name: 'destination-folder',
          head: 'a',
          branch: 'feature',
        }
      if (command === 'git_open_repository')
        return { root: args.path, name: 'destination-folder', isWorktree: true }
      throw new Error(`Unexpected ${command}`)
    })
    shell.handleMenu('shell:worktree')
    await vi.waitFor(() => expect(document.querySelector('[data-menu="0"]')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('[data-menu="0"]')!.click()
    const form = document.querySelector<HTMLFormElement>('dialog form')!
    ;(form.elements.namedItem('name') as HTMLInputElement).value = 'Focused patch'
    ;(form.elements.namedItem('destination') as HTMLInputElement).value = '/destination-folder'
    ;(form.elements.namedItem('groupId') as HTMLSelectElement).value = 'work'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(shell.activeRoot).toBe('/destination-folder'))
    expect(shell.state.tabs.find((item) => item.root === '/destination-folder')).toMatchObject({
      name: 'Focused patch',
      groupId: 'work',
      isWorktree: true,
      parentRoot: '/parent',
    })
  })
  it('keeps branch suggestions for the latest clone URL when old discovery finishes late', async () => {
    const reads = [deferred<string[]>(), deferred<string[]>()]
    let index = 0
    boundary.call.mockImplementation((command: string) => {
      if (command === 'git_clone_branches') return reads[index++].promise
      if (command === 'git_cancel_clone') return Promise.resolve()
      throw new Error(`Unexpected ${command}`)
    })
    shell.handleMenu('shell:clone')
    await vi.waitFor(() => expect(document.querySelector('dialog form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('dialog form')!,
      url = form.elements.namedItem('url') as HTMLInputElement
    url.value = 'https://example.test/old.git'
    url.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(index).toBe(1))
    url.value = 'https://example.test/current.git'
    url.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(index).toBe(2))
    reads[1].resolve(['current-branch'])
    await vi.waitFor(() =>
      expect(form.querySelector('datalist option')?.getAttribute('value')).toBe('current-branch'),
    )
    reads[0].resolve(['old-branch'])
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(form.querySelector('datalist option')?.getAttribute('value')).toBe('current-branch')
  })
  it('shows loading, success and invalid states for the current clone address', async () => {
    const reads = [deferred<string[]>(), deferred<string[]>()]
    let index = 0
    boundary.call.mockImplementation((command: string) => {
      if (command === 'git_clone_branches') return reads[index++].promise
      if (command === 'git_cancel_clone') return Promise.resolve()
      throw new Error(`Unexpected ${command}`)
    })
    shell.handleMenu('shell:clone')
    await vi.waitFor(() => expect(document.querySelector('dialog form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('dialog form')!,
      url = form.elements.namedItem('url') as HTMLInputElement,
      state = () => form.querySelector<HTMLElement>('[data-source-state]')!.dataset.sourceState
    expect(url.placeholder).toContain('git://')
    expect(url.title).toContain('git://')
    expect(url.placeholder).toContain('git@')
    url.value = 'git://example.test/valid.git'
    url.dispatchEvent(new Event('input'))
    expect(state()).toBe('loading')
    await vi.waitFor(() => expect(index).toBe(1))
    reads[0].resolve(['main'])
    await vi.waitFor(() => expect(state()).toBe('valid'))
    expect((form.elements.namedItem('destination') as HTMLInputElement).value).toBe(
      '/home/test/valid',
    )
    expect(boundary.call.mock.calls.some(([command]) => command === 'git_clone_repository')).toBe(
      false,
    )
    url.value = 'invalid address'
    url.dispatchEvent(new Event('input'))
    expect(state()).toBe('invalid')
    expect(form.querySelector<HTMLButtonElement>('[type="submit"]')!.disabled).toBe(true)
    url.value = 'git@github.com:owner/missing.git'
    url.dispatchEvent(new Event('input'))
    expect(state()).toBe('loading')
    await vi.waitFor(() => expect(index).toBe(2))
    reads[1].reject(new Error('unavailable'))
    await vi.waitFor(() => expect(state()).toBe('invalid'))
  })
  it('anchors a native worktree menu to its visible toolbar button', async () => {
    shell.initialize(state([repo('/parent')]))
    shell.activeRoot = '/parent'
    render()
    const trigger = document.createElement('button')
    trigger.dataset.gitAction = 'worktree'
    host.append(trigger)
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      x: 400,
      y: 90,
      left: 400,
      top: 90,
      right: 464,
      bottom: 138,
      width: 64,
      height: 48,
      toJSON() {},
    })
    boundary.call.mockResolvedValue([{ path: '/parent', isMain: true }])
    shell.handleMenu('shell:worktree')
    await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
    const menu = document.querySelector<HTMLElement>('.repository-menu')!
    expect(menu.style.left).toBe('400px')
    expect(menu.style.top).toBe('142px')
  })
  it('does not revive a dismissed worktree menu after its read finishes late', async () => {
    shell.initialize(state([repo('/parent')]))
    shell.activeRoot = '/parent'
    const read = deferred<unknown[]>()
    boundary.call.mockReturnValue(read.promise)
    shell.handleMenu('shell:worktree')
    shell.closeDialog()
    read.resolve([{ path: '/parent', isMain: true }])
    await read.promise
    await Promise.resolve()
    expect(document.querySelector('.repository-menu')).toBeNull()
  })
  it('does not revive a dismissed worktree menu when its read fails late', async () => {
    shell.initialize(state([repo('/parent')]))
    shell.activeRoot = '/parent'
    const read = deferred<unknown[]>()
    boundary.call.mockReturnValue(read.promise)
    shell.handleMenu('shell:worktree')
    shell.closeDialog()
    read.reject(new Error('Late worktree read failure'))
    await read.promise.catch(() => {})
    await Promise.resolve()
    expect(document.querySelector('.repository-menu')).toBeNull()
  })
})

it('shows six recent projects and searches the complete local list on demand', async () => {
  shell.initialize(state(Array.from({ length: 9 }, (_, i) => repo(`/project-${i}`))))
  render()
  expect(host.querySelectorAll('.recent-repository')).toHaveLength(6)
  for (const menu of host.querySelectorAll<HTMLButtonElement>('[data-recent-menu]')) {
    expect(menu.getAttribute('aria-haspopup')).toBe('menu')
    expect(menu.title).toBe('More')
    expect(menu.getAttribute('aria-label')).toContain(menu.dataset.recentMenu!.slice(1))
  }
  element('[data-all-repositories]').click()
  await vi.waitFor(() => expect(document.querySelector('[data-project-search]')).not.toBeNull())
  expect(document.querySelectorAll('[data-project]')).toHaveLength(9)
  const heading = document.querySelector('.all-repositories-heading')!
  const selectAll = heading.querySelector<HTMLButtonElement>('[data-select-all]')!
  expect(selectAll.parentElement).toBe(heading)
  expect(selectAll.querySelectorAll('svg path')).toHaveLength(2)
  const input = document.querySelector<HTMLInputElement>('[data-project-search]')!
  input.value = 'project-8'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(document.querySelectorAll('[data-project]')).toHaveLength(1)
  expect(document.querySelector('.all-repositories')?.textContent).toContain('/project-8')
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await vi.waitFor(() => expect(shell.activeRoot).toBe('/project-8'))

  shell.closeDialog()
  host.innerHTML = `${shell.chrome('repository')}<button data-all-repositories class="titlebar-page"></button>`
  shell.attach(host, 'repository')
  for (const selector of ['.titlebar-page']) {
    element(selector).click()
    await vi.waitFor(() => expect(document.querySelector('[data-project-search]')).not.toBeNull())
    expect(document.querySelectorAll('[data-project]')).toHaveLength(9)
    shell.closeDialog()
  }
})

it('opens the shared project picker from the plus menu and preserves it under a project context menu', async () => {
  shell.initialize(state([repo('/alpha'), repo('/beta')]))
  render()
  element('[data-add-repository]').click()
  await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
  const first = [
    ...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]'),
  ][0]!
  expect(first.textContent).toBe('New group')
  expect(first.nextElementSibling?.textContent).toBe('Open existing repository')
  ;[...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]')]
    .find((button) => button.textContent === 'Open existing repository')!
    .click()
  await vi.waitFor(() => expect(document.querySelector('[data-project-search]')).not.toBeNull())
  expect(document.querySelectorAll('[data-project]')).toHaveLength(2)

  const project = document.querySelector<HTMLElement>('[data-project="0"]')!
  project.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 60 }),
  )
  await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
  expect(document.querySelector('[data-project-search]')).not.toBeNull()
  const picker = document.querySelector('.repository-dialog')!
  const contextMenu = document.querySelector('.repository-menu')!
  expect(picker.contains(contextMenu)).toBe(true)
  expect(picker.hasAttribute('open')).toBe(true)
  expect(
    [...contextMenu.querySelectorAll('[data-menu]')].some((button) =>
      button.textContent?.includes('New group'),
    ),
  ).toBe(false)
  shell.closeDialog()
})

it('opens the searchable known-project picker from the File menu action', async () => {
  shell.initialize(state([repo('/alpha'), repo('/beta')]))
  render()
  shell.handleMenu('shell:repositories')
  await vi.waitFor(() => expect(document.querySelector('[data-project-search]')).not.toBeNull())
  expect(document.querySelectorAll('[data-project]')).toHaveLength(2)
  ;[...document.querySelectorAll<HTMLButtonElement>('[data-project]')]
    .find((button) => button.title === '/beta')!
    .click()
  await vi.waitFor(() => expect(shell.activeRoot).toBe('/beta'))
})

it('shows each batch-deleted project path on its own line beneath the project name', async () => {
  shell.initialize(state([repo('/one'), repo('/two')]))
  render()
  shell.handleMenu('shell:repositories')
  await vi.waitFor(() => expect(document.querySelector('[data-project-search]')).not.toBeNull())
  document.querySelector<HTMLInputElement>('[data-select-repository="0"]')!.click()
  document.querySelector<HTMLButtonElement>('[data-delete-selected]')!.click()
  await vi.waitFor(() =>
    expect(document.querySelector('.bulk-project-confirm-list')).not.toBeNull(),
  )
  const rows = [...document.querySelectorAll<HTMLElement>('.bulk-project-confirm-row')]
  expect(rows).toHaveLength(1)
  expect(rows[0]!.children[0].tagName).toBe('STRONG')
  expect(rows[0]!.children[1].tagName).toBe('SPAN')
  expect(rows[0]!.children[1].textContent).toBe(`/${rows[0]!.children[0].textContent}`)
  expect(rows[0]!.classList).toContain('bulk-project-confirm-row')
})

it('opens the active repository context menu with Left and closes it with horizontal arrows', async () => {
  shell.initialize(state([repo('/alpha'), repo('/beta')]))
  render()
  shell.handleMenu('shell:repositories')
  await vi.waitFor(() => expect(document.querySelector('[data-project-search]')).not.toBeNull())
  const search = document.querySelector<HTMLInputElement>('[data-project-search]')!
  for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
    for (const key of ['ArrowDown', 'ArrowLeft', 'Enter'])
      search.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...ime }))
    expect(document.querySelector('.repository-menu')).toBeNull()
    expect(document.querySelector('[data-project="0"]')?.getAttribute('aria-current')).toBe('true')
    expect(search.isConnected).toBe(true)
  }
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(document.querySelector('[data-project="1"]')?.getAttribute('aria-current')).toBe('true')
  search.setSelectionRange(0, 0)
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
  await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
  const picker = document.querySelector('.repository-dialog')!
  const menu = document.querySelector<HTMLElement>('.repository-menu')!
  const first = document.activeElement as HTMLButtonElement
  expect(menu.contains(first)).toBe(true)
  first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(menu.contains(document.activeElement)).toBe(true)
  const active = document.activeElement as HTMLButtonElement
  active.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  await vi.waitFor(() => expect(document.querySelector('.repository-menu')).toBeNull())
  expect(document.querySelector('.repository-dialog')).toBe(picker)
  expect(document.activeElement).toBe(search)
})

it('offers all and individual group projects above folder actions and opens all in order', async () => {
  shell.initialize(state([repo('/one', 'work'), repo('/two', 'work'), repo('/other')]))
  render()
  element('[data-group="work"]').dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 60 }),
  )
  await vi.waitFor(() => expect(document.querySelector('.repository-menu')).not.toBeNull())
  const openRepositories = [
    ...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]'),
  ].find((button) => button.textContent === 'Open existing repository')!
  expect(openRepositories).toBeTruthy()
  const folder = [
    ...document.querySelectorAll<HTMLButtonElement>('.repository-menu [data-menu]'),
  ].find((button) => button.textContent === 'Open project folder')!
  expect(
    openRepositories.compareDocumentPosition(folder) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  openRepositories.click()
  await vi.waitFor(() =>
    expect(document.querySelectorAll('.repository-menu').length).toBeGreaterThan(1),
  )
  const activeMenu = [...document.querySelectorAll<HTMLElement>('.repository-menu')].at(-1)!
  expect(activeMenu.querySelector('h2')?.textContent).toBe('Open existing repository')
  expect(activeMenu.textContent).toContain('Open all')
  expect(activeMenu.textContent).toContain('one')
  expect(activeMenu.textContent).toContain('two')
  ;[...activeMenu.querySelectorAll<HTMLButtonElement>('[data-menu]')]
    .find((button) => button.textContent === 'Open all')!
    .click()
  await vi.waitFor(() => expect(saves).toHaveLength(2))
  expect(shell.activeRoot).toBe('/one')
  expect(
    boundary.call.mock.calls
      .filter(([command]) => command === 'git_open_repository')
      .map(([, args]) => args?.path),
  ).toEqual(['/two', '/one'])
})

it('waits for automatic Git work but rejects pending prompts, dialogs, and cancellation during install prep', async () => {
  const controller = new AbortController()
  window.dispatchEvent(
    new CustomEvent('git:busy', {
      detail: { busy: 'action-trigger', pendingActionPrompts: 0 },
    }),
  )
  const automaticAction = shell.waitForUpdateInstallIdle(controller.signal)
  let idle = false
  void automaticAction.then(() => (idle = true))
  await Promise.resolve()
  expect(idle).toBe(false)
  window.dispatchEvent(
    new CustomEvent('git:busy', {
      detail: { busy: null, pendingActionPrompts: 0 },
    }),
  )
  await expect(automaticAction).resolves.toBeUndefined()

  window.dispatchEvent(
    new CustomEvent('git:busy', {
      detail: { busy: 'action-trigger', pendingActionPrompts: 1 },
    }),
  )
  await expect(shell.waitForUpdateInstallIdle(new AbortController().signal)).rejects.toBeInstanceOf(
    UpdatePreparationBlockedError,
  )

  window.dispatchEvent(
    new CustomEvent('git:busy', {
      detail: { busy: null, pendingActionPrompts: 0 },
    }),
  )
  const dialog = document.createElement('dialog')
  dialog.setAttribute('open', '')
  document.body.append(dialog)
  await expect(shell.waitForUpdateInstallIdle(new AbortController().signal)).rejects.toBeInstanceOf(
    UpdatePreparationBlockedError,
  )
  dialog.remove()

  window.dispatchEvent(
    new CustomEvent('git:busy', {
      detail: { busy: 'fetch', pendingActionPrompts: 0 },
    }),
  )
  const cancelledPreparation = shell.waitForUpdateInstallIdle(controller.signal)
  controller.abort()
  await expect(cancelledPreparation).rejects.toThrow('preparation was cancelled')
  window.dispatchEvent(
    new CustomEvent('git:busy', {
      detail: { busy: null, pendingActionPrompts: 0 },
    }),
  )
})
