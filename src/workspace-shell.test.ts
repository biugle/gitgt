import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceShell } from './workspace-shell'
import { moveRepository, emptyWorkspace, type Repository, type Workspace } from './lib/workspace'
const boundary = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('./lib/api', () => ({
  native: true,
  nativeCall: boundary.call,
  api: {
    syncTabs: async () => {},
    loadPreferences: async () => ({ defaultCloneDirectory: '' }),
    defaultCloneDirectory: async () => '/home/test',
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
let host: HTMLDivElement, shell: WorkspaceShell
let saves: Workspace[],
  navigate: ReturnType<typeof vi.fn<(page: 'welcome' | 'repository' | 'settings') => void>>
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
function drag(from: HTMLElement, to: HTMLElement) {
  const event = new Event('dragstart', { bubbles: true })
  Object.defineProperty(event, 'dataTransfer', { value: { setData: vi.fn(), effectAllowed: '' } })
  from.dispatchEvent(event)
  to.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
  to.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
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
    if (command === 'git_close_repository' || command === 'git_cancel_clone') return
    throw new Error(`Unexpected native call ${command}`)
  })
  shell = new WorkspaceShell({
    locale: () => 'en',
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
  host.remove()
  vi.restoreAllMocks()
})
describe('repository shell interactions', () => {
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
    Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu]'))
      .find((el) => el.textContent === 'Pin to left')!
      .click()
    await vi.waitFor(() =>
      expect(shell.state.groups.find((g) => g.id === 'work')?.pinned).toBe(true),
    )
    expect(element('.repository-groups .pinned-strip [data-group]').dataset.group).toBe('work')
    boundary.call.mockResolvedValue(undefined)
    element('[data-group="work"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu]'))
      .find((el) => el.textContent === 'Open in new window')!
      .click()
    expect(boundary.call).toHaveBeenCalledWith('shell_new_window', { groupId: 'work' })
  })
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
  })
  it('reorders tabs within a group and reorders the two-level group row', async () => {
    shell.initialize(state([repo('/a'), repo('/b'), repo('/c')]))
    render()
    drag(element('[data-tab="/c"]'), element('[data-tab="/a"]'))
    await vi.waitFor(() => expect(saves).toHaveLength(1))
    expect(shell.state.tabs.map((item) => item.root)).toEqual(['/c', '/a', '/b'])
    drag(element('[data-group="other"]'), element('[data-group="work"]'))
    await vi.waitFor(() => expect(saves).toHaveLength(2))
    expect(shell.state.groups.map((group) => group.id)).toEqual(['default', 'other', 'work'])
    expect(shell.state.activeGroupId).toBe('default')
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
  it('refuses deleting an open worktree and explains how to recover without closing its tab', async () => {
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
      throw new Error(`Unexpected ${command}`)
    })
    shell.handleMenu('shell:worktree')
    await vi.waitFor(() => expect(document.querySelector('[data-menu="1"]')).not.toBeNull())
    document
      .querySelector('[data-menu="1"]')!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    const remove = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.repository-menu button'),
    ).find((button) => button.textContent?.startsWith('Delete'))!
    expect(remove.disabled).toBe(true)
    expect(remove.title).toContain('Close this worktree tab')
    remove.click()
    expect(shell.state.tabs.some((item) => item.root === '/parallel')).toBe(true)
    expect(
      boundary.call.mock.calls.some(
        ([command]) => command === 'git_worktree_remove' || command === 'git_close_repository',
      ),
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
  element('[data-all-repositories]').click()
  await vi.waitFor(() => expect(document.querySelector('[data-project-search]')).not.toBeNull())
  expect(document.querySelectorAll('[data-project]')).toHaveLength(9)
  const input = document.querySelector<HTMLInputElement>('[data-project-search]')!
  input.value = 'project-8'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(document.querySelectorAll('[data-project]')).toHaveLength(1)
  expect(document.querySelector('.all-repositories')?.textContent).toContain('/project-8')
})
