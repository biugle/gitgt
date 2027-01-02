import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WorkspaceShell } from './workspace-shell'
import { type Page } from './lib/navigation'
import type { HostedState } from './features/hosted/api'
import { loadRepositoryCatalog } from './repository-copy'
import { clearWindowNotices } from './shared/notice'
import { installTooltips } from './shared/tooltip'
import { emptyWorkspace } from './lib/workspace'

const fake = vi.hoisted(() => ({
  ipc: vi.fn(),
  gitAccounts: vi.fn(),
  links: vi.fn(),
  ssh: vi.fn(),
  settings: vi.fn(),
  mounted: vi.fn(),
  disposed: vi.fn(),
  sync: vi.fn(),
}))
vi.mock('./lib/api', () => ({
  native: true,
  nativeCall: fake.ipc,
  api: {
    syncTabs: fake.sync,
    loadPreferences: async () => ({ defaultCloneDirectory: '/fixture' }),
  },
}))
vi.mock('./features/git/auth-entry', () => ({ mountAuthentication: fake.settings }))
vi.mock('./features/hosted', () => ({ mountHosted: fake.mounted }))
const account = {
  provider: 'github' as const,
  login: 'dev',
  id: 'account',
  source: 'git' as const,
  host: 'github.com',
}
const first = { id: '54', path: 'one/web' },
  second = { id: '55', path: 'two/web' }
const group = { account: account.id, id: 'cloud', name: 'Remote', projects: [first, second] }
let store: HostedState
let shell: WorkspaceShell
let page: Page
function render() {
  document.body.querySelector('main')?.remove()
  const root = document.createElement('main')
  document.body.append(root)
  root.innerHTML =
    (page === 'hosted' ? shell.hosted!.titleButton() : '') +
    shell.chrome(page) +
    (page === 'hosted' ? '<div id="hosted-host"></div>' : '')
  shell.attach(root, page)
}
const element = <T extends HTMLElement = HTMLButtonElement>(selector: string) => {
  const node = document.querySelector<T>(selector)
  if (!node) throw Error(selector + ' missing')
  return node
}
const requests = () =>
  fake.ipc.mock.calls.filter(([op]) => op === 'hosted_request').map(([, data]) => data.request)
const wait = async (sel: string) => vi.waitFor(() => element(sel))
const select = (name: string, value: string) => {
  const input = element<HTMLSelectElement>(`select[name="${name}"]`)
  input.value = value
  input.dispatchEvent(new Event('change', { bubbles: true }))
}
beforeEach(async () => {
  await loadRepositoryCatalog('en')
  vi.clearAllMocks()
  store = { revision: 1, accounts: [account], groups: [group] }
  page = 'welcome'
  fake.mounted.mockReturnValue({ dispose: fake.disposed, updateLocal: vi.fn() })
  fake.sync.mockResolvedValue(undefined)
  fake.gitAccounts.mockResolvedValue({ accounts: [] })
  fake.links.mockReset().mockResolvedValue({})
  fake.ssh.mockResolvedValue([])
  fake.settings.mockReturnValue(vi.fn())
  fake.ipc.mockImplementation(async (op, data) => {
    if (op === 'load_hosted') return store
    if (op === 'hosted_local_links') return fake.links(data)
    if (op === 'save_hosted') {
      if (data.state.revision !== store.revision) throw 'stale'
      store = { ...data.state, revision: store.revision + 1 }
      return store
    }
    if (op === 'hosted_request') {
      if (data.request.operation === 'connect')
        return { ...data.request.account, source: 'keychain' }
      if (data.request.operation === 'repositories')
        return {
          account: {
            ...data.request.account,
            login: data.request.account.login || 'resolved-login',
          },
          ...(data.request.page === 1
            ? { items: [first, second], more: true }
            : { items: [{ id: '66', path: 'third/app' }], more: false }),
        }
    }
    if (op === 'git_ssh_accounts') return fake.ssh(data)
    if (op === 'git_authentication') return fake.gitAccounts(data)
    if (op === 'hosted_cancel' || op === 'git_cancel_read' || op === 'append_error_log') return
    throw Error('Unexpected ' + op)
  })
  shell = new WorkspaceShell({
    locale: () => 'en',
    info: () => ({
      name: 'GitGT',
      version: '0',
      platform: 'macos',
      architecture: 'arm',
      debug: true,
      updatesReady: false,
    }),
    render,
    save: async () => true,
    navigate: (next) => {
      page = next
      render()
    },
  })
  shell.initialize(emptyWorkspace())
  render()
})
afterEach(() => {
  shell.dispose()
  document.body.replaceChildren()
  clearWindowNotices()
})
async function enter() {
  shell.loadHosted()
  ;(await wait('[data-hosted-group]')).click()
  expect(page).toBe('hosted')
}
it('does not load a repository on restore, group changes, cancellation or reopening the last hidden tab', async () => {
  const local = structuredClone(shell.state)
  await enter()
  expect(document.querySelectorAll('[data-hosted-tab]')).toHaveLength(2)
  expect(element('[data-hosted-tab]').textContent).toContain(first.path)
  for (const project of [first, second]) {
    const close = `[data-hosted-tab="${project.id}"] .tab-close`
    element(close).click()
    expect(element('dialog').textContent).toContain('Visible repositories')
    element('[data-cancel]').click()
    expect(element(close)).toBeTruthy()
    element(close).click()
    element('[type=submit]').click()
    await vi.waitFor(() => expect(document.querySelector(close)).toBeNull())
  }
  expect(store.groups[0].projects.every((p) => p.hidden)).toBe(true)
  expect(requests()).toEqual([])
  element('[data-display]').click()
  ;(await wait('input[name=project]')).click()
  element('[type=submit]').click()
  await wait('[data-hosted-tab="54"]')
  expect(requests().map((q) => q.operation)).toEqual(['repositories'])
  expect(fake.mounted).not.toHaveBeenCalled()
  expect(shell.state).toEqual(local)
  expect(fake.sync.mock.calls).toEqual([[[]]])
})
it('drops inactive views once and keeps the active view across unrelated shell paints', async () => {
  await enter()
  element('[data-hosted-tab="54"] button').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledTimes(1))
  render()
  expect(fake.mounted).toHaveBeenCalledTimes(1)
  element('[data-hosted-tab="55"] button').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledTimes(2))
  expect(fake.disposed).toHaveBeenCalledTimes(1)
  shell.handleMenu('shell:close-tab')
  element('[type=submit]').click()
  await vi.waitFor(() => expect(fake.disposed).toHaveBeenCalledTimes(2))
  expect(fake.mounted).toHaveBeenCalledTimes(2)
  expect(shell.activeRoot).toBeNull()
  element('[data-group=default]').click()
  expect(page).toBe('welcome')
})
it('revalidates only the open matching identity, dropping old content and late results without a revision change', async () => {
  shell.initialize({ recent: [{ root: '/known', name: 'Local' }] })
  const update = vi.fn()
  fake.mounted.mockReturnValue({ dispose: fake.disposed, updateLocal: update })
  await enter()
  const controller = shell.hosted!
  const changed = { ...account, login: 'DEV' }
  controller.invalidateCredential(changed)
  expect(fake.mounted).not.toHaveBeenCalled()
  element('[data-hosted-tab="54"] button').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledOnce())
  const [host, old] = fake.mounted.mock.calls[0]
  host.textContent = 'previously accessible content'
  for (const other of [
    { ...account, login: 'someone' },
    { ...account, host: 'enterprise.example' },
    { ...account, provider: 'gitlab' as const },
  ])
    controller.invalidateCredential(other)
  expect(fake.disposed).not.toHaveBeenCalled()
  expect(host.textContent).toBe('previously accessible content')
  let finish!: (value: unknown) => void
  fake.links.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  old.onRepo(first)
  expect(fake.links).toHaveBeenCalledOnce()
  controller.invalidateCredential(changed)
  expect(fake.disposed).toHaveBeenCalledOnce()
  expect(host.textContent).not.toContain('previously accessible content')
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledTimes(2))
  expect(fake.mounted.mock.calls[1][1]).toMatchObject({ account, repo: first })
  finish({ [first.id]: ['/known'] })
  old.onRepo({ ...first, path: 'late/rename' })
  old.onAuth()
  old.onClone(first)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(fake.links).toHaveBeenCalledOnce()
  expect(update).not.toHaveBeenCalled()
  expect(fake.settings).not.toHaveBeenCalled()
  expect(document.querySelector('dialog')).toBeNull()
  expect(store).toEqual({ revision: 1, accounts: [account], groups: [group] })
  render()
  expect(fake.mounted).toHaveBeenCalledTimes(2)
})
it.each(['home', 'local'] as const)(
  'does not remount a revalidating repository after switching to %s',
  async (target) => {
    await enter()
    element('[data-hosted-tab="54"] button').click()
    await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledOnce())
    shell.hosted!.invalidateCredential(account)
    element(target === 'home' ? '[data-hosted-home]' : '[data-group=default]').click()
    shell.hosted!.invalidateCredential(account)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fake.mounted).toHaveBeenCalledOnce()
    expect(fake.disposed).toHaveBeenCalledOnce()
    expect(requests()).toEqual([])
  },
)
it('links authentication to the draft, keeps tokens outside group metadata and retains selections across pages', async () => {
  store = { revision: 0, groups: [], accounts: [] }
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  await wait('[data-add-account]')
  const name = element<HTMLInputElement>('[name=group]')
  name.value = 'Private'
  expect(document.querySelector('[type=password]')).toBeNull()
  expect(document.querySelectorAll('[data-add-account]')).toHaveLength(1)
  element('[data-add-account]').click()
  await vi.waitFor(() => expect(fake.settings).toHaveBeenCalledOnce())
  expect(fake.settings.mock.calls[0][1]).toEqual({ provider: 'github', host: '', login: '' })
  store = { ...store, accounts: [{ ...account, source: 'keychain' }], revision: 1 }
  fake.settings.mock.calls[0][2](account.id)
  await wait('[data-load]')
  expect(element<HTMLInputElement>('[name=group]').value).toBe('Private')
  element('[data-load]').click()
  ;(await wait('input[name=project]')).click()
  expect(element<HTMLInputElement>('[name=all]').indeterminate).toBe(true)
  element('[data-next]').click()
  ;(await wait('[value="66"]')).click()
  element('[type=submit]').click()
  await wait('[data-hosted-tab="66"]')
  expect(requests().map((q) => q.operation)).toEqual(['repositories', 'repositories'])
  expect(requests()[1].account).not.toHaveProperty('id')
  expect(store.groups[0].projects.map((p) => p.id)).toEqual(['54', '66'])
  expect(JSON.stringify(store)).not.toContain('test-only-credential')
  expect(fake.mounted).not.toHaveBeenCalled()
  element('[data-display]').click()
  await wait('input[value="55"]')
  const checks = () =>
    Array.from(document.querySelectorAll<HTMLInputElement>('[name=project]'), (input) => [
      input.value,
      input.checked,
    ])
  expect(checks()).toEqual([
    ['54', true],
    ['55', false],
    ['66', true],
  ])
  expect(element<HTMLInputElement>('[name=all]').indeterminate).toBe(true)
  element('input[value="55"]').click()
  element('[data-cancel]').click()
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  await wait('input[value="55"]')
  expect(checks()).toEqual([
    ['54', false],
    ['55', false],
    ['66', false],
  ])
  expect(requests()).toHaveLength(2)
  expect(store.groups[0].projects.map((p) => p.id)).toEqual(['54', '66'])
})
it('keeps remote accounts separate on account switches, and cancels abandoned list reads', async () => {
  store.accounts = [account, { ...account, id: '2', login: 'other' }]
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  ;(await wait('[data-load]')).click()
  ;(await wait('input[name=project]')).click()
  select('account', '2')
  expect(document.querySelector('input[name=project]')).toBeNull()
  expect(element('[type=submit]').disabled).toBe(true)
  select('account', account.id)
  expect(element<HTMLInputElement>('input[name=project]').checked).toBe(false)
  expect(requests()).toHaveLength(1)
  select('account', '2')
  let resolve!: (result: unknown) => void
  fake.ipc.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r
      }),
  )
  element('[data-load]').click()
  const last = requests().at(-1)
  expect(last.account.login).toBe('other')
  element('[data-cancel]').click()
  expect(fake.ipc).toHaveBeenCalledWith('hosted_cancel', { requestId: last.requestId })
  resolve({ items: [first], more: false })
  await Promise.resolve()
  expect(document.querySelector('dialog')).toBeNull()
  expect(store.groups).toEqual([group])
})
it.each(['save', 'finish'] as const)(
  'keeps saved projects editable while waiting for account access (%s first)',
  async (order) => {
    await enter()
    let resolve!: (value: unknown) => void
    fake.ipc.mockResolvedValueOnce(store)
    fake.ipc.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    element('[data-display]').click()
    await wait('input[name=project]')
    const request = requests().at(-1)
    const search = element<HTMLInputElement>('[name=search]')
    expect(search.disabled).toBe(false)
    expect(element('.hosted-projects').hasAttribute('inert')).toBe(false)
    expect(element('[data-load]').disabled).toBe(true)
    search.value = 'two'
    search.dispatchEvent(new Event('input'))
    element('input[value="55"]').click()
    expect(element('[type=submit]').disabled).toBe(false)
    const finish = () =>
      resolve({ account, items: [first, second, { id: '66', path: 'two/other' }], more: false })
    if (order === 'finish') {
      finish()
      await wait('input[value="66"]')
      expect(search.value).toBe('two')
      expect(document.querySelector('input[value="54"]')).toBeNull()
      expect(element<HTMLInputElement>('input[value="55"]').checked).toBe(false)
    }
    element('[type=submit]').click()
    await vi.waitFor(() => expect(document.querySelector('dialog')).toBeNull())
    if (order === 'save') {
      expect(fake.ipc).toHaveBeenCalledWith('hosted_cancel', { requestId: request.requestId })
      finish()
      await Promise.resolve()
    }
    expect(store.groups[0].projects).toEqual([first])
  },
)
it.each(['network', 'auth', 'credential', 'denied'])(
  'keeps saved and hidden projects after %s and invalidates a rejected catalog',
  async (reason) => {
    store.groups = [{ ...group, projects: [first, { ...second, hidden: true, pinned: true }] }]
    await enter()
    element('[data-display]').click()
    ;(await wait('[data-next]:not([hidden])')).click()
    await wait('input[value="66"]')
    fake.ipc.mockRejectedValueOnce(reason)
    element('[data-load]').click()
    await wait('.form-error.danger')
    const retry = reason === 'network'
    expect(!!document.querySelector('input[value="66"]')).toBe(retry)
    expect(element<HTMLInputElement>('input[value="54"]').checked).toBe(true)
    expect(element<HTMLInputElement>('input[value="55"]').checked).toBe(false)
    element('[data-cancel]').click()
    element('[data-display]').click()
    await wait('[data-load]:enabled')
    expect(requests().map((r) => r.page)).toEqual(retry ? [1, 2, 1] : [1, 2, 1, 1])
    expect(!!document.querySelector('input[value="66"]')).toBe(retry)
    expect(store.groups[0].projects[1]).toEqual({ ...second, hidden: true, pinned: true })
  },
)
it('rejects a lookup from a different platform login without restoring its catalog', async () => {
  await enter()
  element('[data-display]').click()
  ;(await wait('[data-next]:not([hidden])')).click()
  await wait('input[value="66"]')
  fake.ipc.mockResolvedValueOnce({
    account: { ...account, login: 'another' },
    items: [{ id: '99', path: 'another/private' }],
    more: false,
  })
  const search = element<HTMLInputElement>('[name=search]')
  search.value = 'another/private'
  search.dispatchEvent(new Event('input'))
  element('[data-find]').click()
  await wait('.form-error.danger')
  expect(document.querySelector('.hosted-form')?.textContent).not.toContain('another/private')
  expect(element('[data-load]').textContent).toContain('Authorize')
  element('[data-cancel]').click()
  element('[data-display]').click()
  await wait('[data-next]:not([hidden])')
  expect(requests().map((r) => r.page)).toEqual([1, 2, 1, 1])
  expect(document.querySelector('input[value="66"]')).toBeNull()
  expect(store.groups).toEqual([group])
})
it('does not reuse catalog windows after expiration, a credential change or a different verified login', async () => {
  await enter()
  const now = Date.now
  const clock = vi.spyOn(Date, 'now')
  try {
    for (const step of ['load', 'expired', 'keychain', 'another login']) {
      if (step === 'expired') clock.mockImplementation(() => now() + 300_001)
      if (step === 'keychain' || step === 'another login') {
        store = {
          ...store,
          revision: store.revision + 1,
          accounts: [
            { ...account, source: 'keychain', login: step === 'keychain' ? 'dev' : 'other' },
          ],
        }
      }
      element('[data-display]').click()
      await wait('[data-next]:not([hidden])')
      expect(document.querySelector('input[value="66"]')).toBeNull()
      element('[data-next]').click()
      await wait('input[value="66"]')
      element('[data-cancel]').click()
    }
    expect(requests().map((r) => r.page)).toEqual([1, 2, 1, 2, 1, 2, 1, 2])
  } finally {
    clock.mockRestore()
  }
})
it('does not let a stale confirmation overwrite changes from another window', async () => {
  await enter()
  element('.tab-close').click()
  store = { ...store, revision: 2, groups: [{ ...group, name: 'Renamed', projects: [second] }] }
  shell.receiveHosted(store)
  await vi.waitFor(() => expect(element('[data-hosted-group]').textContent).toContain('Renamed'))
  element('[type=submit]').click()
  await vi.waitFor(() =>
    expect(fake.ipc.mock.calls.some(([op]) => op === 'save_hosted')).toBe(true),
  )
  expect(store.groups[0].projects).toEqual([second])
  expect(shell.hosted?.group?.name).toBe('Renamed')
  expect(fake.mounted).not.toHaveBeenCalled()
})

it('updates local copies as known roots change without remounting or accepting a stale lookup', async () => {
  const local = { root: '/known/main', name: 'Other name' }
  const other = { root: '/known/other', name: 'web' }
  const imported = { root: '/known/new', name: 'Renamed' }
  shell.initialize({ recent: [local, other] })
  const open = vi.spyOn(shell, 'open').mockResolvedValue(undefined)
  const update = vi.fn()
  fake.mounted.mockReturnValue({ dispose: fake.disposed, updateLocal: update })
  await enter()
  element('[data-hosted-tab="54"] button').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledOnce())
  const onRepo = fake.mounted.mock.calls[0][1].onRepo
  let finish!: (value: unknown) => void
  fake.links.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done
      }),
  )
  onRepo({ ...first, web: 'https://github.com/one/web', writable: true })
  expect(fake.links).toHaveBeenCalledWith({ host: account.host, repos: [first] })
  render()
  expect(fake.links).toHaveBeenCalledOnce()
  fake.links.mockResolvedValue({ [first.id]: [local.root, imported.root, '/unknown'] })
  shell.receiveWorkspace({ recent: [other, imported] })
  render()
  await vi.waitFor(() => expect(update).toHaveBeenCalledOnce())
  const jump = update.mock.calls[0][0]
  finish({ [first.id]: [local.root] })
  await vi.waitFor(() => expect(fake.links).toHaveBeenCalledTimes(2))
  jump()
  await vi.waitFor(() => expect(open).toHaveBeenCalledWith(expect.objectContaining(imported)))
  shell.receiveWorkspace({ recent: [other] })
  render()
  await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(2))
  expect(update.mock.calls.at(-1)![0]).toBeUndefined()
  jump()
  expect(open).toHaveBeenCalledOnce()
  expect(fake.mounted).toHaveBeenCalledOnce()
})

it('shows known copies on saved projects while the account read waits and preserves checkbox focus', async () => {
  shell.initialize({ recent: [{ root: '/known' }] })
  await enter()
  let finish!: (value: unknown) => void
  fake.links.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done
      }),
  )
  const invoke = fake.ipc.getMockImplementation()!
  let complete!: (value: unknown) => void
  fake.ipc.mockImplementation((op, data) =>
    op === 'hosted_request'
      ? new Promise((done) => {
          complete = done
        })
      : invoke(op, data),
  )
  element('[data-display]').click()
  const original = await wait('input[value="54"]')
  original.focus()
  finish({ [first.id]: ['/known'], [second.id]: ['/not-imported'] })
  await wait('[data-local="54"]:not([hidden])')
  expect(element('[data-local="55"]').hidden).toBe(true)
  expect(document.activeElement).toBe(original)
  element('[data-cancel]').click()
  complete({ account, items: [first], more: false })
  await Promise.resolve()
  expect(store.groups).toEqual([group])
})

it('only prefills the requested transport and a local group when cloning a hosted project', async () => {
  await enter()
  element('[data-hosted-tab="54"] button').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledOnce())
  const source = {
    ...first,
    https: 'https://github.com/one/web.git',
    ssh: 'git@github.com:one/web.git',
  }
  fake.mounted.mock.calls[0][1].onClone(source)
  await wait('input[name=url]')
  const field = element<HTMLInputElement>('input[name=url]')
  expect(field.value).toBe(source.https)
  select('transport', 'SSH')
  expect(field.value).toBe(source.ssh)
  expect(
    Array.from(element<HTMLSelectElement>('select[name=group]').options, (o) => o.value),
  ).toEqual(['default'])
  element('[data-cancel]').click()
  expect(fake.ipc.mock.calls.some(([op]) => op === 'git_clone')).toBe(false)
  expect(page).toBe('hosted')
  expect(shell.state.tabs).toEqual([])
})
it('discards a draft selection if its identity disappears before saving', async () => {
  store = { ...store, groups: [], accounts: [account, { ...account, id: '2', login: 'other' }] }
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  ;(await wait('[data-load]')).click()
  ;(await wait('input[name=project]')).click()
  expect(document.querySelector('[data-auth]')).toBeNull()
  element<HTMLInputElement>('[name=group]').value = 'Draft'
  store = { ...store, revision: 2, accounts: store.accounts.slice(1) }
  shell.receiveHosted(store)
  await vi.waitFor(() => expect(shell.hosted?.state.revision).toBe(2))
  element('[type=submit]').click()
  await vi.waitFor(() => expect(element<HTMLInputElement>('[name=group]').value).toBe('Draft'))
  expect(fake.ipc.mock.calls.some(([op]) => op === 'save_hosted')).toBe(false)
  expect(element<HTMLSelectElement>('[name=account]').value).toBe('2')
  expect(document.querySelector('input[name=project]')).toBeNull()
  expect(element('[type=submit]').disabled).toBe(true)
})

it.each([
  ['github', 'github.com', 'me@example.org', ''],
  ['gitlab', 'gitlab.com', 'oauth2', '/org/repo.git'],
  ['gitee', 'gitee.com', 'username', ''],
  ['gitlab', 'gitlab.example.org:8443', 'build', '/org/core.git'],
  ['gitea', 'gitea.example.org:8443', 'build', '/org/core.git'],
])(
  'selects Git identity %s %s without enrolling it separately',
  async (provider, host, username, path) => {
    store = { revision: 0, groups: [], accounts: [] }
    const item = { url: 'https://' + host + path, username, stored: true }
    fake.gitAccounts.mockResolvedValue({
      accounts: [item, item, { ...item, stored: false, username: 'missing' }],
    })
    element('[data-add-repository]').click()
    ;(await wait('button.emphasis-accent')).click()
    const name = (await wait('[name=group]')) as HTMLInputElement
    name.value = 'Personal'
    const options = element<HTMLSelectElement>('select[name=account]')
    await vi.waitFor(() => expect(options.disabled).toBe(false))
    expect(options.options.length).toBe(1)
    expect(options.options[0].text).toContain(username)
    expect(requests()).toEqual([])
    expect(document.querySelector('input[type=password]')).toBeNull()
    element('[data-load]').click()
    ;(await wait('input[name=project]')).click()
    expect(store.accounts).toEqual([])
    expect(requests()[0].account).toMatchObject({
      provider,
      host,
      source: 'git',
      login: '',
      gitUsername: username,
    })
    expect(requests()[0].account.path ?? '').toBe(path)
    element('[data-next]').click()
    await wait('[value="66"]')
    expect(requests()[1].account.login).toBe('resolved-login')
    element('[type=submit]').click()
    await wait('[data-hosted-tab="54"]')
    expect(store.accounts).toHaveLength(1)
    expect(store.accounts[0]).toMatchObject({
      id: store.groups[0].account,
      provider,
      host,
      source: 'git',
      login: 'resolved-login',
      gitUsername: username,
    })
    expect(requests().map((q) => q.operation)).toEqual(['repositories', 'repositories'])
  },
)
it('does not display a misleading empty state during discovery and cancels abandoned reads', async () => {
  store = { revision: 0, groups: [], accounts: [] }
  let finish!: (v: unknown) => void
  fake.gitAccounts.mockImplementation(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  await vi.waitFor(() => expect(fake.gitAccounts).toHaveBeenCalledOnce())
  expect(document.querySelector('[data-auth]')).toBeNull()
  expect(element('[data-load]').hidden).toBe(true)
  element('[data-cancel]').click()
  expect(fake.ipc).toHaveBeenCalledWith('git_cancel_read', {
    requestId: fake.gitAccounts.mock.calls[0][0].requestId,
  })
  finish({ accounts: [{ url: 'https://github.com/', username: 'dev', stored: true }] })
  await Promise.resolve()
  expect(document.querySelector('dialog')).toBeNull()
  expect(requests()).toEqual([])
  expect(store.accounts).toEqual([])
})
it('keeps the selected identity when delayed discovery adds other accounts, and rejects unsafe URLs', async () => {
  const selected = { ...account, id: 'other', login: 'two' }
  store = { revision: 1, groups: [], accounts: [account, selected] }
  let finish!: (v: unknown) => void
  fake.gitAccounts.mockImplementation(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  await vi.waitFor(() => expect(fake.gitAccounts).toHaveBeenCalledOnce())
  select('account', 'other')
  finish({
    accounts: [
      'https://github.com',
      'https://github.com/',
      'https://gitee.com/',
      'https://unrecognized.example.com/',
      'https://github.com.attacker.test/',
      'http://gitlab.com',
      'https://github.com/?access_token=hidden',
      'https://user:pass@github.com',
    ].map((url) => ({ url, username: 'dev', stored: true })),
  })
  const input = element<HTMLSelectElement>('[name=account]')
  await vi.waitFor(() => expect(input.options.length).toBe(3))
  expect(input.value).toBe('other')
  expect(input.textContent).not.toContain('hidden')
  expect(requests()).toEqual([])
})

it.each(['gitlab', 'gitea'] as const)(
  'distinguishes both saved Git scopes for %s on an ambiguous host without contacting it on open',
  async (provider) => {
    store = { revision: 0, groups: [], accounts: [] }
    fake.gitAccounts.mockResolvedValue({
      accounts: ['http:', 'https:'].map((protocol) => ({
        url: protocol + '//git.example.org/',
        username: 'dev',
        stored: true,
      })),
    })
    element('[data-add-repository]').click()
    ;(await wait('button.emphasis-accent')).click()
    await wait('[data-load]:not([hidden])')
    const options = element<HTMLSelectElement>('select[name=account]')
    expect(options.options.length).toBe(4)
    const choices = Array.from(options.options).filter((o) =>
      o.text.toLowerCase().startsWith(provider),
    )
    expect(choices).toHaveLength(2)
    expect(choices[0].text).toContain('http://git.example.org')
    select('account', choices[0].value)
    expect(requests()).toEqual([])
    element('[data-load]').click()
    await wait('input[name=project]')
    expect(requests()[0].account).toMatchObject({
      provider,
      host: 'git.example.org',
      gitUsername: 'dev',
      gitHttp: true,
    })
    select('account', choices[1].value)
    element('[data-load]').click()
    await wait('input[name=project]')
    expect(requests()[1].account.provider).toBe(provider)
    expect(requests()[1].account.gitHttp).toBeFalsy()
  },
)

it.each(['github', 'gitee', 'gitlab', 'gitea'] as const)(
  'adds a %s account through the generic entry without binding the current identity',
  async (provider) => {
    element('[data-add-repository]').click()
    ;(await wait('button.emphasis-accent')).click()
    const name = (await wait('[name=group]')) as HTMLInputElement
    name.value = 'Lab'
    element('[data-add-account]').click()
    await vi.waitFor(() => expect(fake.settings).toHaveBeenCalledOnce())
    expect(fake.settings.mock.calls[0][1]).toEqual({ provider: 'github', host: '', login: '' })
    const fresh = {
      ...account,
      id: 'lab',
      provider,
      login: 'new-user',
      source: 'keychain' as const,
      host: provider === 'gitea' ? 'git.example.org:8443/Services/Team' : provider + '.com',
    }
    store = { ...store, accounts: [account, fresh], revision: 2 }
    fake.settings.mock.calls[0][2](fresh.id)
    await wait('[data-load]')
    expect(element<HTMLInputElement>('[name=group]').value).toBe('Lab')
    expect(element<HTMLSelectElement>('[name=account]').value).toBe(fresh.id)
    expect(requests()).toHaveLength(0)
    element('[data-load]').click()
    ;(await wait('input[name=project]')).click()
    expect(requests()[0].account).toMatchObject({ provider, host: fresh.host })
    element('[type=submit]').click()
    await wait('[data-hosted-tab="54"]')
    expect(store.groups.at(-1)?.account).toBe(fresh.id)
    expect(document.body.textContent).toContain(
      provider === 'github'
        ? 'GitHub'
        : provider === 'gitlab'
          ? 'GitLab'
          : provider === 'gitee'
            ? 'Gitee'
            : 'Gitea',
    )
  },
)

it('restores the group name, account and selected projects when adding an account is cancelled', async () => {
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  const name = (await wait('[name=group]')) as HTMLInputElement
  name.value = 'Keep draft'
  element('[data-load]').click()
  ;(await wait('input[name=project]')).click()
  element('[data-add-account]').click()
  await vi.waitFor(() => expect(fake.settings).toHaveBeenCalledOnce())
  fake.settings.mock.calls[0][2]()
  await wait('[data-load]')
  expect(element<HTMLInputElement>('[name=group]').value).toBe('Keep draft')
  expect(element<HTMLSelectElement>('[name=account]').value).toBe(account.id)
  element('[data-load]').click()
  await wait('input[name=project]')
  expect(element<HTMLInputElement>('input[name=project]').checked).toBe(true)
})

it('shows the group home after creation with no request until a project is opened', async () => {
  store = { ...store, groups: [] }
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  ;(await wait('[data-load]')).click()
  element<HTMLInputElement>('[name=group]').value = '<Remote>'
  ;(await wait('input[name=project]')).click()
  element('[type=submit]').click()
  const home = await wait('.hosted-home')
  expect(home.textContent).toContain('<Remote>')
  expect(home.textContent).toContain('GitHub · @dev · github.com')
  expect(home.querySelector('remote')).toBeNull()
  expect(element('[data-hosted-home]').getAttribute('aria-selected')).toBe('true')
  expect(element('[data-project="54"]').getAttribute('title')).toBe(first.path)
  expect(requests().map((r) => r.operation)).toEqual(['repositories'])
  expect(fake.mounted).not.toHaveBeenCalled()
  element('[data-project="54"] strong').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledOnce())
  expect(element('[data-hosted-home]').getAttribute('aria-selected')).toBe('false')
  element('[data-hosted-home]').click()
  expect(element('.hosted-home')).toBeTruthy()
  expect(fake.disposed).toHaveBeenCalledOnce()
  element('[data-hosted-tab] button').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledTimes(2))
  element('[data-hosted-group]').click()
  expect(element('.hosted-home')).toBeTruthy()
  expect(fake.disposed).toHaveBeenCalledTimes(2)
})
it('focuses the group heading without covering its account, but exposes a clipped name on hover', async () => {
  await enter()
  const stop = new AbortController()
  installTooltips(stop.signal)
  vi.useFakeTimers()
  try {
    const heading = element('.hosted-home h1')
    const name = element('.hosted-home h1 bdi')
    name.style.textOverflow = 'ellipsis'
    Object.defineProperty(name, 'scrollWidth', { value: 300 })
    heading.focus()
    vi.advanceTimersByTime(500)
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    name.dispatchEvent(new Event('pointerover', { bubbles: true }))
    vi.advanceTimersByTime(500)
    expect(element('[role="tooltip"]').textContent).toBe(group.name)
  } finally {
    stop.abort()
    vi.useRealTimers()
  }
})
it('searches pinned and visible group paths locally and excludes hidden tabs from the home', async () => {
  store.groups[0] = {
    ...group,
    projects: [first, { ...second, pinned: true }, { id: '3', path: 'team/hidden', hidden: true }],
  }
  await enter()
  expect(element('[data-project]').dataset.project).toBe(second.id)
  const search = element<HTMLInputElement>('.hosted-home input')
  for (const [text, count] of [
    ['web', 2],
    ['TWO/', 1],
    ['HIDDEN', 0],
    ['', 2],
  ] as const) {
    search.value = text
    search.dispatchEvent(new Event('input'))
    expect(document.querySelectorAll('[data-project]')).toHaveLength(count)
    expect(element('.recent-empty').hidden).toBe(!!count)
  }
  expect(requests()).toEqual([])
  expect(fake.mounted).not.toHaveBeenCalled()
})
it('keeps account management only in Git configuration', async () => {
  await enter()
  element('[data-display]').click()
  const picker = await wait('.hosted-form')
  expect(picker.querySelector('[data-auth]')).toBeNull()
  expect(picker.textContent).not.toContain('Remote accounts')
  expect(picker.querySelector('input[type=password]')).toBeNull()
  element('[data-cancel]').click()
  element('[data-group-management]').click()
  await wait('[data-create-group]')
  expect(document.querySelector('[data-hosted-accounts]')).toBeNull()
  expect(requests().map((q) => q.operation)).toEqual(['repositories'])
})
it('reflects partial selection after select all, filtering and merging additional pages', async () => {
  await enter()
  element('[data-display]').click()
  await wait('[data-next]:not([hidden])')
  const all = element<HTMLInputElement>('[name=all]')
  expect(all.checked).toBe(true)
  all.click()
  expect(all.checked).toBe(false)
  all.click()
  element('[name=project]').click()
  expect(all.indeterminate).toBe(true)
  expect(all.checked).toBe(false)
  const search = element<HTMLInputElement>('[name=search]')
  for (const [text, checked, mixed] of [
    ['two', true, false],
    ['one', false, false],
    ['', false, true],
  ] as const) {
    search.value = text
    search.dispatchEvent(new Event('input'))
    expect([all.checked, all.indeterminate]).toEqual([checked, mixed])
  }
  element('[data-next]').click()
  await wait('[value="66"]')
  expect(document.querySelectorAll('[name=project]')).toHaveLength(3)
  expect(all.indeterminate).toBe(true)
  element('[data-saved]').click()
  expect(document.querySelectorAll('[name=project]')).toHaveLength(1)
  expect(all.checked).toBe(true)
  element('[data-saved]').click()
  expect(document.querySelectorAll('[name=project]')).toHaveLength(3)
  expect(all.indeterminate).toBe(true)
  all.click()
  expect(all.indeterminate).toBe(false)
  expect(all.checked).toBe(true)
  expect(requests()).toHaveLength(2)
})
it.each(['github', 'gitee', 'gitlab', 'gitea'] as const)(
  'only searches %s remotely on an explicit lookup, retaining checked results and the previous list',
  async (provider) => {
    store.accounts = [{ ...account, provider, host: provider + '.com' }]
    await enter()
    element('[data-display]').click()
    await wait('[data-next]:not([hidden])')
    const search = element<HTMLInputElement>('[name=search]')
    const term = provider === 'gitlab' ? 'nested' : 'org/app'
    for (const value of ['org', term]) {
      search.value = value
      search.dispatchEvent(new Event('input'))
      expect(element('[data-find]').hidden).toBe(provider !== 'gitlab' && value === 'org')
    }
    expect(requests()).toHaveLength(1)
    fake.ipc.mockResolvedValueOnce({
      account: store.accounts[0],
      items: [{ id: '86', path: 'org/app' }],
      more: false,
    })
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    search.dispatchEvent(key)
    expect(key.defaultPrevented).toBe(true)
    ;(await wait('[value="86"]')).click()
    expect(requests().at(-1)).toMatchObject({ search: term, page: 1 })
    search.value = ''
    search.dispatchEvent(new Event('input'))
    expect(document.querySelectorAll('[name=project]')).toHaveLength(2)
    expect(element('[data-saved]').textContent).toContain('3')
    expect(requests()).toHaveLength(2)
    element('[type=submit]').click()
    await wait('[data-hosted-tab="86"]')
    expect(store.groups[0].projects.map((p) => p.id)).toEqual(['54', '55', '86'])
  },
)

it('automatically lists GitHub repositories across linked pages without a path or account crossover', async () => {
  await enter()
  const base = fake.ipc.getMockImplementation()!
  fake.ipc.mockImplementation(async (op, data) => {
    if (op !== 'hosted_request') return base(op, data)
    const n = data.request.page
    const items = [
      { id: '54', path: 'DEV/mine' },
      { id: '55', path: 'another/web' },
      { id: '56', path: 'org/app' },
      { id: '57', path: 'org/site' },
      { id: '58', path: 'dev/work' },
    ]
    return {
      account,
      items: [items[n - 1]],
      more: n < 5,
      github: {
        organizations: n === 3 || n === 4 ? [items[n - 1].id] : [],
        ownedTotal: n === 1 ? 2 : undefined,
      },
    }
  })
  element('[data-display]').click()
  await wait('[value="57"]')
  expect(requests().map((r) => r.page)).toEqual([1, 2, 3, 4])
  expect(element('.form-error').textContent).toBe('')
  expect(Array.from(document.querySelectorAll('[data-scope]'), (el) => el.textContent)).toEqual([
    'This page 4',
    'Owned 1',
    'Shared 1',
    'Org 2',
  ])
  expect(element<HTMLInputElement>('[name=all]').indeterminate).toBe(true)
  element('[value="57"]').click()
  element('[data-next]').click()
  await wait('[value="58"]')
  expect(document.querySelectorAll('[name=project]')).toHaveLength(1)
  element('[value="58"]').click()
  element('[data-prev]').click()
  await wait('[value="57"]')
  expect(element<HTMLInputElement>('[value="57"]').checked).toBe(true)
  expect(requests().map((r) => r.page)).toEqual([1, 2, 3, 4, 5, 1, 2, 3, 4])
  expect(requests().every((r) => r.account.login === 'dev' && !r.search)).toBe(true)
  element('[type=submit]').click()
  await vi.waitFor(() =>
    expect(store.groups[0].projects.map((p) => p.id)).toEqual(['54', '55', '57', '58']),
  )
  expect(JSON.stringify(store)).not.toContain('organizations')
})
it('retains the first GitHub page on a network error and retries the missing page with the verified identity', async () => {
  store = { accounts: [], groups: [], revision: 0 }
  fake.gitAccounts.mockResolvedValue({
    accounts: [{ url: 'https://github.com/', username: 'alice@example.org', stored: true }],
  })
  element('[data-add-repository]').click()
  ;(await wait('button.emphasis-accent')).click()
  await wait('[data-load]:enabled:not([hidden])')
  const resolved = { ...account, gitUsername: 'alice@example.org' }
  fake.ipc
    .mockResolvedValueOnce({
      account: resolved,
      items: [first],
      more: true,
      github: { organizations: [] },
    })
    .mockRejectedValueOnce('network')
    .mockResolvedValueOnce({
      account: resolved,
      items: [second],
      more: false,
      github: { organizations: ['55'], sso: true },
    })
  element('[data-load]').click()
  await wait('.form-error.danger')
  element('[name=project]').click()
  element('[data-next]').click()
  await wait('[value="55"]')
  expect(element('.form-error.danger').textContent).toContain('SSO')
  expect(requests().map((r) => [r.page, r.account.login])).toEqual([
    [1, ''],
    [2, 'dev'],
    [2, 'dev'],
  ])
  expect(element<HTMLInputElement>('[value="54"]').checked).toBe(true)
})
it('cancels an in-flight GitHub continuation and does not start the following page after close', async () => {
  await enter()
  const base = fake.ipc.getMockImplementation()!
  let finish!: (v: unknown) => void
  const response = { account, items: [first], more: true, github: { organizations: [] } }
  fake.ipc.mockImplementation(async (op, data) => {
    if (op !== 'hosted_request') return base(op, data)
    if (data.request.page === 1) return response
    return new Promise((resolve) => {
      finish = resolve
    })
  })
  element('[data-display]').click()
  await vi.waitFor(() => expect(requests()).toHaveLength(2))
  element('[data-cancel]').click()
  expect(fake.ipc).toHaveBeenCalledWith('hosted_cancel', { requestId: requests()[1].requestId })
  finish(response)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(requests()).toHaveLength(2)
  expect(document.querySelector('.hosted-form')).toBeNull()
})

it.each([true, false])(
  'routes failed Git access to the matching login (paired SSH %s)',
  async (paired) => {
    const target = { provider: 'github', host: 'github.com', login: 'Alice' }
    fake.gitAccounts.mockResolvedValue({
      accounts: [{ url: 'https://github.com/', username: 'alice', stored: true }],
    })
    fake.ssh.mockResolvedValue([paired ? target : { ...target, login: 'dev' }])
    element('[data-add-repository]').click()
    ;(await wait('button.emphasis-accent')).click()
    await wait('select[name=account]')
    const picker = element<HTMLSelectElement>('select[name=account]')
    await vi.waitFor(() => expect(document.querySelector('[data-probing]')).toBeNull())
    expect(picker.options).toHaveLength(2)
    select('account', picker.options[1].value)
    fake.ipc.mockRejectedValueOnce('auth')
    element('[data-load]').click()
    await vi.waitFor(() => expect(element('[data-load]').textContent).toContain('Authorize'))
    element('[data-load]').click()
    await vi.waitFor(() => expect(fake.settings).toHaveBeenCalledOnce())
    expect(fake.settings.mock.calls[0][1]).toMatchObject(
      paired ? target : { login: '', source: 'git', gitUsername: 'alice' },
    )
    expect(store.accounts).toEqual([account])
  },
)
it.each(['github', 'gitlab', 'gitee'] as const)(
  'merges %s SSH logins and returns to the same draft after Git configuration',
  async (provider) => {
    const ssh = { provider, host: provider + '.com', login: 'Alice' }
    store = { accounts: [account], groups: [], revision: 1 }
    let finish!: (accounts: unknown[]) => void
    fake.ssh.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    element('[data-add-repository]').click()
    ;(await wait('button.emphasis-accent')).click()
    await wait('[name=account]')
    const selectBox = element<HTMLSelectElement>('[name=account]')
    expect(element('[data-probing]').textContent).toContain('SSH')
    await vi.waitFor(() => expect(fake.ssh).toHaveBeenCalledOnce())
    finish([
      ssh,
      { ...ssh, login: 'alice' },
      { provider: 'github', host: 'github.com', login: 'DEV' },
    ])
    await vi.waitFor(() => expect(selectBox.options).toHaveLength(2))
    expect(document.querySelector('[data-probing]')).toBeNull()
    element<HTMLInputElement>('[name=group]').value = 'Cloud'
    expect(selectBox.options[0].text).toContain('SSH')
    select('account', selectBox.options[1].value)
    expect(element('[data-load]').textContent).toContain('Authorize')
    element('[data-load]').click()
    await vi.waitFor(() => expect(fake.settings).toHaveBeenCalledOnce())
    expect(fake.settings.mock.calls[0][1]).toMatchObject(ssh)
    expect(requests()).toEqual([])
    store = {
      ...store,
      accounts: [account, { ...ssh, source: 'keychain', id: 'new' }],
      revision: 2,
    }
    fake.settings.mock.calls[0][2]('new')
    await wait('[data-load]')
    expect(element<HTMLInputElement>('[name=group]').value).toBe('Cloud')
    expect(element<HTMLSelectElement>('[name=account]').value).toBe('new')
    element('[data-load]').click()
    await wait('[name=project]')
    expect(requests()[0].account).toMatchObject({ ...ssh, source: 'keychain' })
    expect(element<HTMLSelectElement>('[name=account]').options).toHaveLength(2)
  },
)

it('keeps the display control next to home and switches only among this group’s visible tabs', async () => {
  store.groups = [
    {
      ...group,
      projects: [
        first,
        { ...second, pinned: true },
        { id: '56', path: 'hidden/legacy', hidden: true },
      ],
    },
    { ...group, id: 'other', name: 'Personal', projects: [{ id: '57', path: 'other/app' }] },
  ]
  await enter()
  expect(element('[data-hosted-home]').nextElementSibling).toBe(element('[data-display]'))
  expect(document.querySelectorAll('[data-display]')).toHaveLength(1)
  expect(element('[data-display] svg')).toBeTruthy()
  for (const project of [second, first]) {
    element('[data-hosted-switch]').click()
    const input = (await wait('input[data-project-search]')) as HTMLInputElement
    const choices = element('.all-repositories')
    expect(choices.querySelectorAll('[data-project]')).toHaveLength(2)
    expect(choices.querySelectorAll('input')).toHaveLength(0)
    expect(choices.textContent).not.toMatch(/hidden|other/)
    input.value = project.path
    input.dispatchEvent(new Event('input'))
    expect(choices.querySelectorAll('[data-project]')).toHaveLength(1)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await vi.waitFor(() => expect(element('[data-hosted-switch]').textContent).toBe(project.path))
    expect(element('[data-hosted-tab][data-active="true"]').dataset.hostedTab).toBe(project.id)
  }
  expect(requests()).toEqual([])
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledTimes(2))
})

it('rechecks the chosen path, never falls through to another copy, and ignores late responses when the tab changes', async () => {
  const one = { root: '/first/web', name: 'web' }
  const two = { root: '/second/web', name: 'web' }
  shell.initialize({ recent: [one, two] })
  const update = vi.fn()
  const menu = vi.spyOn(shell, 'menu').mockImplementation(() => {})
  const open = vi.spyOn(shell, 'open').mockResolvedValue(undefined)
  fake.mounted.mockReturnValue({ dispose: fake.disposed, updateLocal: update })
  fake.links.mockResolvedValue({ [first.id]: [one.root, two.root, one.root, '/not/imported'] })
  await enter()
  element('[data-hosted-tab="54"] button').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledOnce())
  fake.mounted.mock.calls[0][1].onRepo(first)
  await vi.waitFor(() => expect(update).toHaveBeenCalledOnce())
  const jump = update.mock.calls[0][0]
  jump()
  const choices = menu.mock.calls[0][1]
  expect(choices.map((r) => r.hint)).toEqual([one.root, two.root])
  fake.links.mockResolvedValue({ [first.id]: [two.root] })
  await choices[0].action()
  expect(open).not.toHaveBeenCalled()
  await jump()
  await vi.waitFor(() => expect(open).toHaveBeenCalledWith(expect.objectContaining(two)))
  open.mockClear()
  let finish!: (value: unknown) => void
  fake.links.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done
      }),
  )
  jump()
  jump()
  expect(fake.links).toHaveBeenCalledTimes(4)
  element('[data-hosted-tab="55"] button').click()
  finish({ [first.id]: [two.root] })
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledTimes(2))
  expect(open).not.toHaveBeenCalled()
})

it('removes a stale open action when the local remote changes without a workspace update', async () => {
  const local = { root: '/main', name: 'web' }
  shell.initialize({ recent: [local] })
  const open = vi.spyOn(shell, 'open').mockResolvedValue(undefined)
  const update = vi.fn()
  fake.mounted.mockReturnValue({ dispose: fake.disposed, updateLocal: update })
  fake.links.mockResolvedValueOnce({ [first.id]: [local.root] }).mockResolvedValue({})
  await enter()
  element('[data-hosted-tab="54"] button').click()
  await vi.waitFor(() => expect(fake.mounted).toHaveBeenCalledOnce())
  const view = fake.mounted.mock.calls[0][1]
  view.onRepo(first)
  await vi.waitFor(() => expect(update).toHaveBeenCalledOnce())
  update.mock.calls[0][0]()
  await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(2))
  expect(update.mock.calls.at(-1)![0]).toBeUndefined()
  expect(open).not.toHaveBeenCalled()
})

const orgButton = '[data-scope="organizations"]'
const orgCatalog = (
  items = [{ id: '54', path: 'dev/own' }, second],
  organizations: string[] = [],
) => ({
  account,
  items,
  more: false,
  github: { organizations },
})
it('loads memberships only on demand and keeps the organization directory separate from the account catalog', async () => {
  await enter()
  const base = fake.ipc.getMockImplementation()!
  fake.ipc.mockImplementation(async (op, data) => {
    if (op !== 'hosted_request') return base(op, data)
    const { operation, organization, page } = data.request
    if (operation === 'organizations')
      return page === 1
        ? { items: ['org1', 'org2'], more: true, publicOnly: true }
        : { items: ['org3'], more: false, publicOnly: true }
    if (organization)
      return {
        ...orgCatalog(
          [{ id: String(page + 100), path: organization + '/project-' + page }],
          [String(page + 100)],
        ),
        more: page < 2,
      }
    return orgCatalog()
  })
  element('[data-display]').click()
  await wait('[data-scope="owned"]:not([hidden])')
  for (const [scope, id] of [
    ['owned', '54'],
    ['shared', '55'],
  ]) {
    element('[data-scope="' + scope + '"]').click()
    expect(element<HTMLInputElement>('[name="project"]').value).toBe(id)
    expect(document.querySelectorAll('[name=project]')).toHaveLength(1)
  }
  expect(requests()).toHaveLength(1)
  element(orgButton).click()
  await wait('select[name=org] option[value="org2"]')
  expect(requests().map((r) => r.operation)).toEqual(['repositories', 'organizations'])
  select('org', '>')
  await wait('select[name=org] option[value="org3"]')
  expect(requests().at(-1)).toMatchObject({ operation: 'organizations', publicOnly: true, page: 2 })
  select('org', 'org3')
  await wait('input[value="102"]')
  expect(
    requests()
      .slice(-2)
      .map((r) => [r.organization, r.search, r.page]),
  ).toEqual([
    ['org3', undefined, 1],
    ['org3', undefined, 2],
  ])
  element('input[value="102"]').click()
  const search = element<HTMLInputElement>('[name=search]')
  search.value = 'project-2'
  search.dispatchEvent(new Event('input'))
  expect(document.querySelectorAll('[name=project]')).toHaveLength(1)
  expect(element<HTMLInputElement>('[name=all]').checked).toBe(true)
  expect(element(orgButton).textContent).toBe('Org 2')
  search.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
  )
  expect(requests()).toHaveLength(5)
  element('[data-scope="all"]').click()
  expect(document.querySelector('input[value="102"]')).toBeNull()
  expect(requests()).toHaveLength(5)
  element('[data-saved]').click()
  expect(element<HTMLInputElement>('input[value="102"]').checked).toBe(true)
  element('[type=submit]').click()
  await wait('[data-hosted-tab="102"]')
  expect(store.groups[0].projects.at(-1)).toEqual({
    id: '102',
    path: 'org3/project-2',
    hidden: false,
  })
  expect(JSON.stringify(store)).not.toContain('org1')
})
it.each([true, false])(
  'retains the selected organization across scopes until explicitly cleared (automatic %s)',
  async (automatic) => {
    await enter()
    const base = fake.ipc.getMockImplementation()!
    fake.ipc.mockImplementation(async (op, data) => {
      if (op !== 'hosted_request') return base(op, data)
      if (data.request.operation === 'organizations')
        return { items: automatic ? ['team'] : ['team', 'other'], more: false }
      if (!data.request.organization) return orgCatalog()
      return {
        ...orgCatalog([{ id: '81', path: 'team/tools' }], ['81']),
        publicRead: automatic,
      }
    })
    element('[data-display]').click()
    ;(await wait(orgButton + ':not([hidden])')).click()
    if (!automatic) {
      await wait('select[name=org] option[value="team"]')
      select('org', 'team')
    }
    const project = 'input[value="81"]'
    ;(await wait(project)).click()
    const search = element<HTMLInputElement>('[name=search]')
    search.value = 'tools'
    search.dispatchEvent(new Event('input'))
    element(orgButton).click()
    expect(search.value).toBe('tools')
    for (const scope of ['owned', 'shared', 'all', 'saved']) {
      element(scope === 'saved' ? '[data-saved]' : `[data-scope="${scope}"]`).click()
      if (scope !== 'saved') expect(document.querySelector(project)).toBeNull()
      element(orgButton).click()
      expect(element<HTMLSelectElement>('[name=org]').value).toBe('team')
      expect(element<HTMLInputElement>(project).checked).toBe(true)
      expect(element(orgButton).textContent).toBe('Org 1')
      expect(element('.form-error').textContent?.includes('public repositories')).toBe(automatic)
    }
    select('org', '')
    element('[data-scope="all"]').click()
    element(orgButton).click()
    expect(element<HTMLSelectElement>('[name=org]').value).toBe('')
    expect(document.querySelector(project)).toBeNull()
    expect(requests()).toHaveLength(3)
  },
)

it('restarts an interrupted organization request only when returning to that scope', async () => {
  await enter()
  const base = fake.ipc.getMockImplementation()!
  let resolve: ((response: unknown) => void) | undefined
  fake.ipc.mockImplementation(async (op, data) => {
    if (op !== 'hosted_request') return base(op, data)
    if (data.request.operation === 'organizations') return { items: ['team'], more: false }
    if (!data.request.organization) return orgCatalog()
    if (!resolve)
      return new Promise((done) => {
        resolve = done
      })
    return orgCatalog([{ id: '81', path: 'team/current' }], ['81'])
  })
  element('[data-display]').click()
  ;(await wait(orgButton + ':not([hidden])')).click()
  await vi.waitFor(() => expect(requests().at(-1).organization).toBe('team'))
  const requestId = requests().at(-1).requestId
  element(orgButton).click()
  expect(requests()).toHaveLength(3)
  element('[data-scope="owned"]').click()
  expect(fake.ipc).toHaveBeenCalledWith('hosted_cancel', { requestId })
  element(orgButton).click()
  await wait('input[value="81"]')
  resolve!(orgCatalog([{ id: '82', path: 'team/old' }], ['82']))
  await new Promise((done) => setTimeout(done, 0))
  expect(requests()).toHaveLength(4)
  expect(document.querySelector('[value="82"]')).toBeNull()
  expect(element(orgButton).textContent).toBe('Org 1')
})

it('can discover a single organization with no account matches and recover from a denied organization without discarding other projects', async () => {
  await enter()
  const base = fake.ipc.getMockImplementation()!
  fake.ipc.mockImplementation(async (op, data) => {
    if (op !== 'hosted_request') return base(op, data)
    if (data.request.operation === 'organizations') return { items: ['org1'], more: false }
    if (data.request.organization === 'org1') throw 'denied'
    if (data.request.organization === 'org2')
      return orgCatalog([{ id: '103', path: 'org2/test' }], ['103'])
    return orgCatalog()
  })
  element('[data-display]').click()
  ;(await wait(orgButton + ':not([hidden])')).click()
  await wait('.form-error.danger')
  expect(requests().at(-1)).toMatchObject({ organization: 'org1' })
  expect(element('.hosted-empty').textContent).toBe('Select organization')
  const search = element<HTMLInputElement>('[name=search]')
  search.value = 'org2'
  search.dispatchEvent(new Event('input'))
  element('[data-find]').click()
  await wait('input[value="103"]')
  expect(requests().at(-1)).toMatchObject({ organization: 'org2' })
  element('[data-scope="all"]').click()
  expect(element<HTMLInputElement>('input[value="54"]').checked).toBe(true)
  expect(requests()).toHaveLength(4)
})
it.each(['close', 'filter', 'credential'])(
  'cancels organization discovery on %s and ignores late results',
  async (reason) => {
    await enter()
    const base = fake.ipc.getMockImplementation()!
    let resolve!: (response: unknown) => void
    fake.ipc.mockImplementation(async (op, data) => {
      if (op !== 'hosted_request') return base(op, data)
      if (data.request.operation === 'organizations')
        return new Promise((done) => {
          resolve = done
        })
      return orgCatalog()
    })
    element('[data-display]').click()
    ;(await wait(orgButton + ':not([hidden])')).click()
    const requestId = requests().at(-1).requestId
    if (reason === 'close') element('[data-cancel]').click()
    else if (reason === 'filter') element('[data-scope="owned"]').click()
    else {
      shell.hosted!.invalidateCredential({ ...account, login: 'someone' })
      expect(shell.hosted!.cachedCatalog(account)).toBeTruthy()
      shell.hosted!.invalidateCredential({ ...account, login: 'Dev' })
      expect(shell.hosted!.cachedCatalog(account)).toBeUndefined()
    }
    expect(fake.ipc).toHaveBeenCalledWith('hosted_cancel', { requestId })
    resolve({ items: ['late'], more: false })
    await new Promise((done) => setTimeout(done, 0))
    expect(requests()).toHaveLength(2)
    expect(document.querySelector('[value=late]')).toBeNull()
  },
)

it('uses the same pin in the strip and home and recovers a hidden repository outside the account catalog', async () => {
  const hidden = { id: '80', path: 'team/other', pinned: true, hidden: true }
  store.groups = [{ ...group, projects: [first, { ...second, pinned: true }, hidden] }]
  await enter()
  const pin = element('[data-hosted-tab="55"] .repository-tab-open svg').innerHTML
  expect(element('[data-project="55"] svg').innerHTML).toBe(pin)
  expect(element('[data-project="54"] svg').innerHTML).not.toBe(pin)
  element('[data-display]').click()
  await wait('[data-next]:not([hidden])')
  expect(
    element('input[value="55"]').closest('label')!.querySelector('span[title] > svg')?.innerHTML,
  ).toBe(pin)
  element('[data-saved]').click()
  const restore = element<HTMLInputElement>('input[value="80"]')
  expect(restore.checked).toBe(false)
  restore.click()
  element('[type=submit]').click()
  await wait('[data-hosted-tab="80"]')
  expect(store.groups[0].projects.at(-1)).toEqual({ ...hidden, hidden: false })
})

it.each(['auth', 'credential'])(
  'removes transient organization choices and picks on directory %s',
  async (reason) => {
    await enter()
    const base = fake.ipc.getMockImplementation()!
    fake.ipc.mockImplementation(async (op, data) => {
      if (op !== 'hosted_request') return base(op, data)
      if (data.request.operation === 'organizations') throw reason
      return orgCatalog([{ id: '72', path: 'outside/demo' }], ['72'])
    })
    element('[data-display]').click()
    ;(await wait('input[value="72"]')).click()
    element(orgButton).click()
    await wait('.form-error.danger')
    expect(document.querySelector('select[name=org] option')).toBeNull()
    expect(document.querySelector('input[value="72"]')).toBeNull()
    expect(element('[data-load]').textContent).toContain('Authorize')
    expect(element<HTMLInputElement>('input[value="54"]').checked).toBe(true)
    element('[type=submit]').click()
    await vi.waitFor(() => expect(document.querySelector('dialog')).toBeNull())
    expect(store.groups[0].projects).toEqual(group.projects)
  },
)

it.each(['cancel', 'complete', 'slow'])(
  'scopes the delayed authorization reminder to the pending directory read (%s)',
  async (action) => {
    await enter()
    element('[data-display]').click()
    await wait('[data-next]:not([hidden])')
    const message = element('.hosted-form h2 .form-error')
    const hint = 'system authorization prompt'
    let finish!: (value: unknown) => void
    fake.ipc.mockImplementationOnce(
      () =>
        new Promise((done) => {
          finish = done
        }),
    )
    vi.useFakeTimers()
    try {
      element('[data-load]').click()
      expect(message.textContent).not.toContain(hint)
      const complete = () => finish(orgCatalog())
      if (action === 'cancel') element('[data-cancel]').click()
      if (action === 'complete') complete()
      await vi.advanceTimersByTimeAsync(6500)
      expect(message.textContent?.includes(hint)).toBe(action === 'slow')
      if (action !== 'complete') complete()
      await vi.advanceTimersByTimeAsync(6500)
      expect(message.textContent).not.toContain(hint)
      expect(requests()).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  },
)

it.each(['denied', 'public'] as const)(
  'does not mix directory visibility between organization pages (%s)',
  async (outcome) => {
    await enter()
    const base = fake.ipc.getMockImplementation()!
    fake.ipc.mockImplementation(async (op, data) => {
      if (op !== 'hosted_request') return base(op, data)
      const { operation, organization, page } = data.request
      if (operation === 'organizations') return { items: ['project-team'], more: false }
      if (!organization) return orgCatalog()
      if (page === 2 && outcome === 'denied') throw 'denied'
      const id = String(700 + page)
      return {
        ...orgCatalog([{ id, path: 'project-team/part-' + page }], [id]),
        publicRead: outcome === 'public',
        more: page === 1,
      }
    })
    element('[data-display]').click()
    ;(await wait(orgButton + ':not([hidden])')).click()
    await vi.waitFor(() =>
      expect(requests().at(-1)).toMatchObject({ organization: 'project-team', page: 2 }),
    )
    await wait('[data-load]:enabled')
    expect(
      requests()
        .slice(-2)
        .map((r) => r.publicOnly),
    ).toEqual([undefined, outcome === 'public' ? true : undefined])
    if (outcome === 'denied') {
      expect(document.querySelector('[value="701"]')).toBeNull()
      expect(element('.form-error').classList.contains('danger')).toBe(true)
      element('[data-scope="all"]').click()
      expect(element<HTMLInputElement>('[value="54"]').checked).toBe(true)
    } else {
      expect(element('.form-error').textContent).toContain('public repositories')
      expect(element(orgButton).textContent).toBe('Org 2')
      element('[value="701"]').click()
      element('[type=submit]').click()
      await wait('[data-hosted-tab="701"]')
      expect(store.groups[0].projects.at(-1)).toEqual({
        id: '701',
        path: 'project-team/part-1',
        hidden: false,
      })
    }
  },
)
