import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { GitSettings } from './GitSettings'
import { api } from '../lib/ipc'
import { useGit } from '../store/git'
import { useSettings } from '../store/settings'
import { useWorkspace } from '../store/workspace'
import { useUi } from '../store/ui'
import { applyLocale, t } from '../i18n'
import * as shell from '../../../lib/api'
import { repositoryText } from '../../../repository-copy'
import { api as shellApi } from '../../../lib/api'
import * as clipboard from '../../../lib/clipboard'
import * as errorLog from '../../../lib/error-log-api'

let host: HTMLDivElement, renderer: Root
let initialGit: ReturnType<typeof useGit.getState>,
  initialWorkspace: ReturnType<typeof useWorkspace.getState>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  initialGit = useGit.getState()
  initialWorkspace = useWorkspace.getState()
  useGit.setState({ busy: null })
  for (const method of ['loadPreferences', 'loadProjectPreferences', 'loadIdentity'] as const)
    vi.spyOn(useGit.getState(), method).mockResolvedValue(undefined)
  vi.spyOn(api, 'gitGlobalIgnore').mockResolvedValue('')
  vi.spyOn(api, 'gitGlobalIdentity').mockResolvedValue({ name: '', email: '' })
  vi.spyOn(api, 'gitRemotes').mockResolvedValue([])
  vi.spyOn(useUi.getState(), 'toast')
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useGit.setState(initialGit, true)
  useWorkspace.setState(initialWorkspace, true)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const save = () =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent?.trim() === t('common.save'),
  )!
const select = async (name: string) =>
  act(async () => {
    ;[...host.querySelectorAll<HTMLButtonElement>('.git-settings-nav button')]
      .find((button) => button.textContent?.trim() === name)!
      .click()
  })
const toggle = () =>
  host.querySelector<HTMLButtonElement>(
    `[role="switch"][aria-label="${t('git.settings.autoStatus')}"]`,
  )!

function expectSaveNotice(success: boolean) {
  const notice = host
    .querySelector('h2')!
    .parentElement!.querySelector<HTMLElement>('[data-notice-kind]')
  expect(notice?.dataset.noticeKind).toBe(success ? 'success' : 'error')
  expect(notice?.textContent).toBe(t(success ? 'git.settings.saved' : 'git.settings.saveFailed'))
  expect(useUi.getState().toast).not.toHaveBeenCalled()
}

it('saves edited sections together after navigation and does not rewrite unchanged drafts', async () => {
  const patch = vi.spyOn(useSettings.getState(), 'patch').mockResolvedValue(true)
  await act(async () => renderer.render(<GitSettings root={null} onClose={() => {}} />))
  const initialEnabled = toggle().getAttribute('aria-checked') === 'true'
  await act(async () => toggle().click())
  await select(t('git.config.navPreview'))
  const highlight = host.querySelector<HTMLButtonElement>(
    `[role="switch"][aria-label="${t('显示语法高亮按钮')}"]`,
  )!
  expect(highlight.getAttribute('aria-checked')).toBe('false')
  await act(async () => highlight.click())
  const input = host.querySelector<HTMLInputElement>(`[aria-label="${t('git.preview.size')}"]`)!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '144')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
  await select(t('git.config.navProject'))
  expect(toggle().getAttribute('aria-checked')).toBe(String(!initialEnabled))
  expect(input.value).toBe('144')
  expect(input.closest('[hidden]')).not.toBeNull()
  await act(async () => save().click())
  expect(patch).toHaveBeenCalledTimes(2)
  expect(patch).toHaveBeenCalledWith(expect.objectContaining({ gitAutoRefresh: !initialEnabled }), {
    notifyOnError: false,
  })
  expect(patch).toHaveBeenCalledWith(
    expect.objectContaining({ gitDiffPreviewBytes: 144 * 1024, gitSyntaxHighlight: true }),
    {
      notifyOnError: false,
    },
  )
  expectSaveNotice(true)
  await act(async () => save().click())
  expect(patch).toHaveBeenCalledTimes(2)
})

it('reports failed persistence without success and retains the draft for retry', async () => {
  const patch = vi
    .spyOn(useSettings.getState(), 'patch')
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true)
  await act(async () => renderer.render(<GitSettings root={null} onClose={() => {}} />))
  await act(async () => toggle().click())
  await act(async () => save().click())
  expectSaveNotice(false)
  await act(async () => save().click())
  expect(patch).toHaveBeenCalledTimes(2)
  expectSaveNotice(true)
})

it('logs preference write errors and shows exactly one failure in the settings dialog', async () => {
  const initial = useSettings.getState()
  const failure = new Error('write denied')
  const record = vi.spyOn(errorLog, 'recordCapturedError').mockImplementation(() => {})
  vi.spyOn(shellApi, 'patchPreferences').mockRejectedValue(failure)
  try {
    await act(async () => renderer.render(<GitSettings root={null} onClose={() => {}} />))
    await act(async () => toggle().click())
    await act(async () => save().click())
    expect(record).toHaveBeenCalledWith(failure, 'git-settings-operation')
    expectSaveNotice(false)
    expect(host.querySelectorAll('[data-notice-kind]')).toHaveLength(1)
  } finally {
    await act(async () => useSettings.setState(initial, true))
  }
})

it.each([true, false])(
  'saves only the project refresh Fetch override when the effective value is %s',
  async (enabled) => {
    const root = '/test/settings-refresh'
    useWorkspace.setState({
      roots: [{ id: root, name: 'Demo', isGitRepo: true }],
      activeRootId: root,
    })
    const preferences = {
      ...useGit.getState().preferences,
      refreshFetchAll: enabled,
      fetchAllRemotes: !enabled,
    }
    useGit.setState({ projectPreferences: { [root]: preferences } })
    const persist = vi.spyOn(api, 'gitSetProjectPreferences').mockResolvedValue({
      ...preferences,
      refreshFetchAll: !enabled,
    })
    await act(async () => renderer.render(<GitSettings root={root} onClose={() => {}} />))
    const control = host.querySelector<HTMLButtonElement>(
      `[role="switch"][aria-label="${t('git.settings.refreshFetchAll')}"]`,
    )!
    expect(control.getAttribute('aria-checked')).toBe(String(enabled))
    await act(async () => control.click())
    await act(async () => control.click())
    await act(async () => save().click())
    expect(persist).not.toHaveBeenCalled()
    await act(async () => control.click())
    await act(async () => save().click())
    expect(persist).toHaveBeenCalledExactlyOnceWith(root, { refreshFetchAll: !enabled })
    expect(control.getAttribute('aria-checked')).toBe(String(!enabled))
  },
)

it('propagates a project Git configuration write failure to the shared save result', async () => {
  const root = '/test/settings-save'
  useWorkspace.setState({
    roots: [{ id: root, name: 'Demo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ projectPreferences: { [root]: useGit.getState().preferences } })
  vi.spyOn(api, 'gitSetProjectPreferences').mockRejectedValue(new Error('write denied'))
  vi.spyOn(useUi.getState(), 'showGitFailure').mockImplementation(() => {})
  await act(async () => renderer.render(<GitSettings root={root} onClose={() => {}} />))
  await act(async () =>
    host
      .querySelector<HTMLButtonElement>(
        `[role="switch"][aria-label="${t('git.settings.backgroundFetch')}"]`,
      )!
      .click(),
  )
  await act(async () => save().click())
  expect(api.gitSetProjectPreferences).toHaveBeenCalledExactlyOnceWith(root, {
    backgroundFetch: false,
  })
  expectSaveNotice(false)
})

const project = '/test/remote-settings'
const origin = {
  url: 'https://example.org/owner/repo',
  pushUrls: ['git@example.org:owner/repo', 'git@mirror.example.org:owner/repo'],
  useFetchUrl: false,
  tracking: ['main', 'feature/one'],
  editable: true,
  snapshot: 'original',
}
const remoteButton = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) =>
      !button.closest('[hidden]') &&
      (button.textContent?.trim() === label || button.getAttribute('aria-label') === label),
  )!
const clickRemote = (label: string) => act(async () => remoteButton(label).click())
const remoteInput = (label: string) =>
  host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
const fillRemote = (label: string, value: string) =>
  act(async () => {
    const input = remoteInput(label)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
async function openRemotes(details = origin, names = ['company/upstream', 'origin']) {
  useWorkspace.setState({
    roots: [{ id: project, name: 'Demo', isGitRepo: true }],
    activeRootId: project,
  })
  vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
  vi.spyOn(useGit.getState(), 'loadBranches').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitSetRemote').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitRemoveRemote').mockResolvedValue(undefined)
  vi.mocked(api.gitRemotes).mockResolvedValue(names.map((name) => ({ name, url: 'not used' })))
  vi.spyOn(api, 'gitRemoteDetails').mockImplementation(async (_, name) =>
    name === 'origin'
      ? details
      : { ...origin, snapshot: 'complex', editable: false, useFetchUrl: true },
  )
  await import('./GitRemoteSettings')
  await act(async () => renderer.render(<GitSettings root={project} onClose={() => {}} />))
  expect(api.gitRemotes).not.toHaveBeenCalled()
  await select(t('git.config.navRemotes'))
  await vi.waitFor(() =>
    expect(host.textContent).toContain(names.length ? details.url : t('error.git.noRemote')),
  )
}
it('keeps refresh and creation available when no remote exists', async () => {
  await openRemotes(origin, [])
  expect(api.gitRemoteDetails).not.toHaveBeenCalled()
  expect(remoteButton(t('git.refreshTip')).disabled).toBe(false)
  await clickRemote(t('git.settings.addRemote'))
  expect(remoteInput(t('git.settings.remoteName')).value).toBe('')
})
it.each([true, false])(
  'shows one address without changing the push URL mode (useFetchUrl=%s)',
  async (useFetchUrl) => {
    await openRemotes({ ...origin, pushUrls: [origin.url], useFetchUrl }, ['origin'])
    expect(remoteButton('origin')).toBeUndefined()
    expect(host.textContent).toContain('origin')
    expect(host.textContent?.split(origin.url)).toHaveLength(2)
    expect(host.textContent).toContain(t('获取地址'))
    expect(host.textContent).toContain(t('推送地址'))
    for (const label of [
      t('git.viewRemote'),
      t('git.refreshTip'),
      t('git.settings.addRemote'),
      t('git.settings.removeRemote'),
      t('测试读取'),
    ]) {
      expect(remoteButton(label).disabled).toBe(false)
    }
    await clickRemote(t('common.edit'))
    expect(remoteInput(t('推送使用获取地址')).checked).toBe(useFetchUrl)
  },
)
it('does not infer equality from redacted addresses on a read-only remote', async () => {
  const url = 'https://***@example.org/repo'
  await openRemotes({ ...origin, url, pushUrls: [url], editable: false }, ['origin'])
  expect(host.textContent?.split(url)).toHaveLength(3)
  expect(remoteButton(t('common.edit')).disabled).toBe(true)
})
it('shows a remote copy result in settings and discards feedback from a previous remote', async () => {
  let finish!: () => void
  const write = vi
    .spyOn(clipboard, 'writeClipboard')
    .mockResolvedValueOnce(undefined)
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
  await openRemotes()
  const copy = t('git.graph.copyRef', { name: origin.url })
  await clickRemote(copy)
  expect(write).toHaveBeenCalledWith(origin.url, expect.any(Function))
  const local = () => host.querySelector('h2')!.parentElement!.querySelector('[data-notice-kind]')
  expect(local()?.textContent).toBe(t('diff.copy'))
  await clickRemote(copy)
  await clickRemote('company/upstream')
  await act(async () => save().click())
  expectSaveNotice(true)
  await act(async () => finish())
  expectSaveNotice(true)
})
it('keeps all push destinations in order for a single remote sharing its fetch URL', async () => {
  const pushUrls = [origin.pushUrls[0], origin.url, origin.pushUrls[1]]
  await openRemotes({ ...origin, pushUrls }, ['origin'])
  expect(host.textContent).toContain(t('推送到全部地址', { count: pushUrls.length }))
  expect(host.textContent).toContain(t('推送使用获取地址'))
  for (const url of pushUrls) expect(host.textContent?.split(url)).toHaveLength(2)
  await clickRemote(t('common.edit'))
  pushUrls.forEach((url, index) =>
    expect(remoteInput(t('推送地址序号', { index: index + 1 })).value).toBe(url),
  )
})
it('keeps push URL drafts across sections and refreshes refs and status once after saving', async () => {
  await openRemotes()
  expect(remoteButton('origin').getAttribute('aria-pressed')).toBe('true')
  expect(remoteButton('company/upstream').getAttribute('aria-pressed')).toBe('false')
  expect(host.textContent).not.toContain('not used')
  expect(host.textContent).toContain(t('推送到全部地址', { count: 2 }))
  for (const url of origin.pushUrls) expect(host.textContent).toContain(url)
  await clickRemote(t('common.edit'))
  await clickRemote(t('移除推送地址', { index: 2 }))
  await clickRemote(t('添加推送地址'))
  const next = 'ssh://git@new.example.org/owner/repo'
  await fillRemote(t('推送地址序号', { index: 2 }), next)
  await select(t('git.config.navProject'))
  await act(async () => save().click())
  expect(api.gitSetRemote).toHaveBeenCalledExactlyOnceWith(
    project,
    'origin',
    'origin',
    origin.url,
    [origin.pushUrls[0], next],
    origin.snapshot,
  )
  expect(useGit.getState().refresh).toHaveBeenCalledExactlyOnceWith(project, true, false)
  expect(useGit.getState().loadBranches).toHaveBeenCalledExactlyOnceWith(project, true)
  await act(async () => save().click())
  expect(api.gitSetRemote).toHaveBeenCalledOnce()
})
it('requires distinct push addresses and keeps the original tracking snapshot through rename confirmation', async () => {
  const confirm = vi
    .spyOn(useUi.getState(), 'confirm')
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true)
  await openRemotes()
  await clickRemote(t('common.edit'))
  await fillRemote(t('推送地址序号', { index: 2 }), origin.pushUrls[0])
  await act(async () => save().click())
  expect(api.gitSetRemote).not.toHaveBeenCalled()
  expect(host.querySelector('[role=alert]')?.textContent).toBe(t('远端名称和地址不能为空或重复'))
  expect(host.querySelectorAll('[role=alert]')).toHaveLength(1)
  expect(host.querySelectorAll('input[aria-invalid=true]')).toHaveLength(2)
  expect(host.textContent).not.toContain(t('git.settings.saveFailed'))
  expect(useUi.getState().toast).not.toHaveBeenCalled()
  await act(async () => remoteInput(t('推送使用获取地址')).click())
  expect(host.querySelector('[aria-invalid=true]')).toBeNull()
  await fillRemote(t('git.settings.remoteName'), 'backup')
  await act(async () => save().click())
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ details: origin.tracking }))
  expect(api.gitSetRemote).not.toHaveBeenCalled()
  expect(host.querySelector('[data-notice-kind]')).toBeNull()
  await act(async () => save().click())
  expect(api.gitSetRemote).toHaveBeenCalledExactlyOnceWith(
    project,
    'origin',
    'backup',
    origin.url,
    [],
    origin.snapshot,
  )
})
it('cancels manual probes on remote changes, ignores stale failures and protects inherited multi-URL settings', async () => {
  let reject!: (error: Error) => void
  const read = vi
    .spyOn(api, 'gitTestRemote')
    .mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail
        }),
    )
    .mockResolvedValue(undefined)
  const confirm = vi
    .spyOn(useUi.getState(), 'confirm')
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true)
  await openRemotes()
  expect(read).not.toHaveBeenCalled()
  await clickRemote(t('测试读取'))
  expect(read).toHaveBeenCalledWith(project, 'origin', origin.snapshot, expect.any(String))
  await clickRemote('company/upstream')
  expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[0][3])
  await act(async () => reject(new Error('obsolete')))
  expect(host.textContent).not.toContain('obsolete')
  expect(remoteButton(t('common.edit')).disabled).toBe(true)
  for (const url of origin.pushUrls) expect(host.textContent).toContain(url)
  await clickRemote(t('测试读取'))
  expect(host.textContent).toContain(t('获取地址可读取'))
  await clickRemote(t('git.settings.removeRemote'))
  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({ details: origin.tracking, danger: true }),
  )
  expect(api.gitRemoveRemote).not.toHaveBeenCalled()
  await clickRemote(t('git.settings.removeRemote'))
  expect(api.gitRemoveRemote).toHaveBeenCalledExactlyOnceWith(
    project,
    'company/upstream',
    'complex',
  )
})
it('keeps failed remote drafts for retry, refreshes local state and cancels without a second write', async () => {
  await openRemotes()
  vi.spyOn(useUi.getState(), 'showGitFailure').mockImplementation(() => {})
  vi.mocked(api.gitSetRemote).mockRejectedValueOnce({ code: 'git.remoteChanged', params: {} })
  await clickRemote(t('git.settings.addRemote'))
  await fillRemote(t('git.settings.remoteName'), 'mirror')
  await fillRemote(t('获取地址'), origin.url)
  await act(async () => save().click())
  expect(api.gitSetRemote).toHaveBeenCalledExactlyOnceWith(
    project,
    null,
    'mirror',
    origin.url,
    [],
    undefined,
  )
  expect(remoteInput(t('git.settings.remoteName')).value).toBe('mirror')
  expect(api.gitRemotes).toHaveBeenCalledTimes(2)
  expect(useGit.getState().refresh).toHaveBeenCalledOnce()
  expect(useGit.getState().loadBranches).toHaveBeenCalledOnce()
  await clickRemote(t('common.cancel'))
  await act(async () => save().click())
  expect(api.gitSetRemote).toHaveBeenCalledOnce()
})

it('reconciles partial remote changes without replaying an already published edit', async () => {
  await openRemotes()
  vi.spyOn(useUi.getState(), 'showGitFailure').mockImplementation(() => {})
  vi.mocked(api.gitSetRemote).mockRejectedValueOnce({ code: 'git.remotePartial', params: {} })
  await clickRemote(t('common.edit'))
  await fillRemote(t('获取地址'), 'https://example.org/new')
  await act(async () => save().click())
  expect(remoteInput(t('获取地址'))).toBeNull()
  expect(api.gitRemotes).toHaveBeenCalledTimes(2)
  await act(async () => save().click())
  expect(api.gitSetRemote).toHaveBeenCalledOnce()
})

function setInput(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
async function authentication(url: string, username = 'alias@example.org') {
  vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
    helpers: ['store'],
    globalHelpers: [],
    accounts: [{ url, username, host: new URL(url).host, stored: true, status: 'saved' }],
  })
  vi.spyOn(api, 'gitSaveCredential').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitTestCredential').mockResolvedValue(undefined)
  await act(async () => renderer.render(<GitSettings root={null} onClose={() => {}} />))
  await select(t('git.config.navAuthentication'))
  const password = host.querySelector<HTMLInputElement>('#git-credential-password')!
  const buttons = [...password.closest('section')!.querySelectorAll('button')].filter(
    (b) => b.textContent === t('git.auth.test'),
  )
  expect(buttons).toHaveLength(1)
  expect(password.closest('section')?.textContent).not.toContain('Remote accounts')
  expect(password.value).toBe('')
  return {
    change: (v: string) => act(async () => setInput(password, v)),
    test: () => act(async () => buttons[0].click()),
    notice: () => host.querySelector('h2')!.parentElement!.querySelector('[data-notice-kind]'),
  }
}
const authTabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role=tablist] [role=tab]')]
const authPassword = () => host.querySelector<HTMLInputElement>('#git-credential-password')!

it('keeps HTTPS, platform tokens and SSH in a single keyboard-accessible tab strip with isolated drafts', async () => {
  const app = await import('../../hosted/api')
  const account = { provider: 'github' as const, host: 'github.com', login: 'alice' }
  const ssh = vi.spyOn(api, 'gitSshInfo').mockResolvedValue({
    global: { command: '', paths: { keyPath: '', configPath: '' } },
    effectiveCommand: '',
    environmentOverride: false,
    configPath: '',
    keys: [],
    hosts: [],
  })
  const updateSsh = vi.spyOn(api, 'gitSetSshPaths').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([account])
  const state = { revision: 1, accounts: [], groups: [] }
  vi.spyOn(app, 'readHosted').mockResolvedValue(state)
  vi.spyOn(app, 'saveHosted').mockResolvedValue(state)
  const request = vi.spyOn(app, 'hosted').mockResolvedValue({ ...account, source: 'keychain' })
  vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
  const git = await authentication('https://github.com', 'alice')
  const tabs = authTabs()
  expect(tabs.map((button) => button.textContent)).toEqual([
    'HTTPS',
    repositoryText('en', '访问令牌'),
    'SSH',
  ])
  const selected = (n: number) => {
    expect(tabs.filter((tab) => tab.tabIndex === 0)).toEqual([tabs[n]])
    expect(tabs.filter((tab) => tab.getAttribute('aria-selected') === 'true')).toEqual([tabs[n]])
    const panel = document.getElementById(tabs[n].getAttribute('aria-controls')!)!
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[n].id)
  }
  const move = async (key: string, next: number) => {
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }))
    })
    expect(document.activeElement).toBe(tabs[next])
    selected(next)
  }
  selected(0)
  const help = (label: string, description: string) => {
    const tip = host.querySelector<HTMLElement>(`[role=img][aria-label="${label}"]`)!
    expect(tip.tabIndex).toBe(0)
    expect(tip.dataset.tip).toBe(description)
    expect(tip.querySelector('svg')).toBeTruthy()
  }
  help(t('git.auth.globalHelpers'), t('全局凭据助手说明'))
  await git.change('https-draft')
  tabs[0].focus()
  await move('ArrowRight', 1)
  expect(authPassword().value).toBe('')
  expect(ssh).not.toHaveBeenCalled()
  await act(async () => setInput(authPassword(), 'token-draft'))
  await move('End', 2)
  expect(ssh).toHaveBeenCalledOnce()
  help(t('git.ssh.keyFile'), t('SSH密钥文件说明'))
  help(t('git.ssh.configFile'), t('SSH配置文件说明'))
  help(t('git.ssh.effective'), t('有效SSH说明'))
  help(t('git.settings.keys'), t('SSH代理说明'))
  const keyInput = host.querySelector<HTMLInputElement>(
    `input[aria-label="${t('git.ssh.keyFile')}"]`,
  )!
  await act(async () => setInput(keyInput, '/fixture/id'))
  await move('ArrowRight', 0)
  expect(authPassword().value).toBe('https-draft')
  await move('ArrowLeft', 2)
  expect(keyInput.value).toBe('/fixture/id')
  expect(ssh).toHaveBeenCalledOnce()
  await move('Home', 0)
  await move('ArrowRight', 1)
  expect(authPassword().value).toBe('token-draft')
  expect(request).not.toHaveBeenCalled()
  await act(async () => save().click())
  expect(api.gitSaveCredential).toHaveBeenCalledExactlyOnceWith(null, {
    url: 'https://github.com',
    username: 'alice',
    password: 'https-draft',
    remove: false,
  })
  expect(request).toHaveBeenCalledExactlyOnceWith(
    'connect',
    { account: { ...account, source: 'keychain' } },
    expect.any(AbortSignal),
    'token-draft',
  )
  expect(updateSsh).toHaveBeenCalledExactlyOnceWith({ keyPath: '/fixture/id', configPath: '' }, '')
})
it('does not recreate a removed HTTPS account when saving another authentication tab', async () => {
  const app = await import('../../hosted/api')
  vi.spyOn(app, 'readHosted').mockResolvedValue({ revision: 1, accounts: [], groups: [] })
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([])
  vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
  await authentication('https://github.com', 'alice')
  vi.mocked(api.gitAuthentication).mockResolvedValue({
    helpers: [],
    globalHelpers: [],
    accounts: [],
  })
  const remove = [...authPassword().closest('section')!.querySelectorAll('button')].find(
    (button) => button.textContent === t('git.settings.removeCredential'),
  )!
  await act(async () => remove.click())
  await act(async () => authTabs()[1].click())
  expect(host.textContent).toContain(repositoryText('en', '缺少认证'))
  await act(async () => save().click())
  expect(api.gitSaveCredential).toHaveBeenCalledExactlyOnceWith(null, {
    url: 'https://github.com',
    username: 'alice',
    password: null,
    remove: true,
  })
})
it('keeps an explicit HTTPS selection while SSH discovery finishes and never opens a token page by switching tabs', async () => {
  const app = await import('../../hosted/api')
  vi.spyOn(app, 'readHosted').mockResolvedValue({ revision: 1, accounts: [], groups: [] })
  const request = vi.spyOn(app, 'hosted')
  vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
    accounts: [],
    helpers: [],
    globalHelpers: [],
  })
  let finish!: (items: Awaited<ReturnType<typeof api.gitSshAccounts>>) => void
  vi.spyOn(api, 'gitSshAccounts').mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  await act(async () => renderer.render(<GitSettings root={null} onClose={() => {}} />))
  await select(t('git.config.navAuthentication'))
  const [https, token] = authTabs()
  await act(async () => https.click())
  await act(async () => finish([{ provider: 'github', host: 'github.com', login: 'alice' }]))
  expect(https.getAttribute('aria-selected')).toBe('true')
  await act(async () => token.click())
  expect(authPassword().getAttribute('aria-label')).toBe(repositoryText('en', '访问令牌'))
  expect(host.textContent).toContain('alice')
  expect(request).not.toHaveBeenCalled()
})
it.each(['github.com', 'gitee.com', 'gitlab.com', 'gitlab.example.org:8443'])(
  'uses the selected %s account without testing a host as a repository',
  async (hostName) => {
    const auth = await authentication('https://' + hostName + '/')
    const invoke = vi.spyOn(shell, 'nativeCall').mockResolvedValue({ login: 'resolved' })
    for (const draft of ['', 'test-only', '']) {
      await auth.change(draft)
      expect(auth.notice()).toBeNull()
      await auth.test()
      expect(invoke).toHaveBeenLastCalledWith(
        'hosted_request',
        expect.objectContaining({
          request: expect.objectContaining({
            operation: 'test',
            account: expect.objectContaining({
              source: 'git',
              host: hostName,
              gitUsername: 'alias@example.org',
              login: '',
            }),
          }),
          secret: draft || undefined,
        }),
      )
      expect(auth.notice()?.textContent).toContain('@resolved')
    }
    expect(api.gitSaveCredential).not.toHaveBeenCalled()
    expect(api.gitTestCredential).not.toHaveBeenCalled()
  },
)
it.each(['https://github.com/org/project.git', 'http://git.example.org/'])(
  'keeps %s on the isolated Git probe and reports a missing credential in the dialog',
  async (url) => {
    const auth = await authentication(url)
    for (const draft of ['', 'trial', '']) {
      await auth.change(draft)
      await auth.test()
      expect(api.gitTestCredential).toHaveBeenLastCalledWith(null, expect.any(String), {
        url,
        username: 'alias@example.org',
        password: draft || null,
        remove: false,
      })
      expect(auth.notice()?.textContent).toBe(t('git.auth.testSuccess'))
    }
    vi.mocked(api.gitTestCredential).mockRejectedValueOnce({ code: 'git.credentialHelperMissing' })
    await auth.test()
    expect(auth.notice()?.textContent).toBe(repositoryText('en', '已存凭据不可用'))
    expect(api.gitSaveCredential).not.toHaveBeenCalled()
  },
)
it('cancels the active platform test, leaves the saved credential alone and lets the user retry', async () => {
  const auth = await authentication('https://github.com')
  let reject!: (e: string) => void
  const invoke = vi.spyOn(shell, 'nativeCall').mockImplementation(async (op) => {
    if (op === 'hosted_cancel') {
      reject('cancelled')
      return
    }
    return new Promise((_resolve, rejectTest) => {
      reject = rejectTest
    })
  })
  await auth.test()
  const requestId = (invoke.mock.calls[0][1] as { request: { requestId: string } }).request
    .requestId
  const cancel = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === t('common.cancel'),
  )!
  await act(async () => cancel.click())
  expect(invoke).toHaveBeenCalledWith('hosted_cancel', { requestId })
  expect(auth.notice()).toBeNull()
  invoke.mockRejectedValueOnce('auth')
  await auth.test()
  expect(auth.notice()?.getAttribute('data-notice-kind')).toBe('error')
  expect(api.gitSaveCredential).not.toHaveBeenCalled()
  expect(useGit.getState().busy).toBeNull()
})

async function storedTokens() {
  const app = await import('../../hosted/api')
  const account = {
    provider: 'github' as const,
    host: 'github.com',
    source: 'keychain' as const,
    login: 'Alice',
  }
  const accounts = [
    { ...account, id: 'a' },
    { ...account, id: 'b', login: 'bob' },
  ]
  vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
    helpers: [],
    globalHelpers: [],
    accounts: [],
  })
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([{ ...account, login: 'alice' }])
  vi.spyOn(app, 'readHosted').mockResolvedValue({ revision: 1, accounts, groups: [] })
  const persist = vi.spyOn(app, 'saveHosted')
  const saveGit = vi.spyOn(api, 'gitSaveCredential')
  const request = vi.spyOn(app, 'hosted').mockResolvedValue('fixture-saved-value')
  await act(async () => renderer.render(<GitSettings root={null} onClose={() => {}} />))
  await select(t('git.config.navAuthentication'))
  const field = host.querySelector<HTMLInputElement>('#git-credential-password')!
  const eye = field.nextElementSibling as HTMLButtonElement
  const toggle = () => act(async () => eye.click())
  expect(request).not.toHaveBeenCalled()
  expect(field.type).toBe('password')
  expect(field.value).toBe('')
  expect(eye.disabled).toBe(false)
  const changeAccount = async () => {
    const picker = field.closest('section')!.querySelector<HTMLButtonElement>('.git-picker')!
    await act(async () => picker.click())
    const item = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find((b) =>
      b.textContent?.includes('bob'),
    )!
    await act(async () => item.click())
    expect(picker.textContent).toContain('bob')
  }
  return { account, field, eye, toggle, request, persist, saveGit, changeAccount }
}
it.each(['auth', 'busy'])(
  'keeps the original platform identity available to retry removal after %s',
  async (failure) => {
    const { account, field, request, persist, saveGit } = await storedTokens()
    vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
    const remove = () =>
      [...field.closest('section')!.querySelectorAll('button')].find(
        (button) => button.textContent === t('git.settings.removeCredential'),
      )!
    request.mockRejectedValueOnce(failure).mockResolvedValueOnce(null)
    await act(async () => remove().click())
    expect(host.querySelector('[data-notice-kind=error]')).toBeTruthy()
    expect(remove().disabled).toBe(false)
    await act(async () => remove().click())
    const action = ['disconnect', { account, accountId: 'a' }]
    expect(request.mock.calls).toEqual([action, action])
    expect(persist).not.toHaveBeenCalled()
    expect(saveGit).not.toHaveBeenCalled()
  },
)
it.each(['eye', 'blur', 'leave', 'timeout', 'account', 'method'] as const)(
  'forgets the read-only preview on %s and never submits a displayed platform token',
  async (reason) => {
    const { account, field, eye, toggle, request, persist, saveGit, changeAccount } =
      await storedTokens()
    vi.useFakeTimers()
    try {
      await toggle()
      expect(request).toHaveBeenCalledWith(
        'revealToken',
        { account, accountId: 'a' },
        expect.any(AbortSignal),
      )
      expect(field.type).toBe('text')
      expect(field.value).toBe('fixture-saved-value')
      expect(field.readOnly).toBe(true)
      expect(eye.getAttribute('aria-pressed')).toBe('true')
      await act(async () => save().click())
      expect(persist).not.toHaveBeenCalled()
      expect(saveGit).not.toHaveBeenCalled()
      expect(request).toHaveBeenCalledOnce()
      if (reason === 'eye') await toggle()
      if (reason === 'leave') await select(t('git.config.navPreview'))
      if (reason === 'method') {
        await act(async () => authTabs()[0].click())
        expect(authPassword().value).toBe('')
        expect(authPassword().type).toBe('password')
        await act(async () => authTabs()[1].click())
      }
      if (reason === 'blur')
        await act(async () => {
          window.dispatchEvent(new Event('blur'))
        })
      if (reason === 'timeout')
        await act(async () => {
          vi.advanceTimersByTime(30001)
        })
      if (reason === 'account') await changeAccount()
      expect(field.type).toBe('password')
      expect(field.value).toBe('')
      expect(field.readOnly).toBe(false)
      expect(eye.getAttribute('aria-pressed')).toBe('false')
      expect(request).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  },
)
it('discards a cancelled late preview, keeps failures local and never reveals a saved token when clearing drafts', async () => {
  const { field, toggle, request, changeAccount } = await storedTokens()
  let done!: (value: string) => void
  request.mockReturnValueOnce(
    new Promise<string>((resolve) => {
      done = resolve
    }),
  )
  await toggle()
  await changeAccount()
  expect(request.mock.calls[0][2]?.aborted).toBe(true)
  await act(async () => done('late'))
  expect(field.value).toBe('')
  request.mockRejectedValueOnce('credential')
  await toggle()
  expect(host.querySelector('[data-notice-kind=error]')).toBeTruthy()
  expect(field.value).toBe('')
  expect(field.type).toBe('password')
  await act(async () => setInput(field, 'draft'))
  await toggle()
  expect(field.value).toBe('draft')
  expect(field.type).toBe('text')
  await act(async () => setInput(field, ''))
  expect(request).toHaveBeenCalledTimes(2)
  expect(field.type).toBe('password')
})
it('aligns both authentication menus with the control and opens the browser only on request', async () => {
  const app = await import('../../hosted/api')
  const request = vi.spyOn(app, 'hosted').mockResolvedValue(null)
  vi.spyOn(app, 'readHosted').mockResolvedValue({ revision: 1, accounts: [], groups: [] })
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([
    { host: 'github.com', provider: 'github', login: 'alice' },
  ])
  await authentication('https://github.com', 'alice')
  expect(
    (host.querySelector('#git-credential-password')!.nextElementSibling as HTMLButtonElement)
      .disabled,
  ).toBe(true)
  for (const name of ['git.settings.authentication', 'git.settings.helpers'] as const) {
    const trigger = host.querySelector<HTMLButtonElement>(`.git-picker[aria-label="${t(name)}"]`)!
    for (const width of [174, 572, 701]) {
      vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(4, 2, width, 28))
      await act(async () => trigger.click())
      expect(document.querySelector<HTMLElement>('[data-context-menu]')?.style.width).toBe(
        width + 'px',
      )
      await act(async () => trigger.click())
    }
  }
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!
  await act(async () => button(repositoryText('en', '访问令牌')).click())
  expect(request).not.toHaveBeenCalled()
  const input = host.querySelector<HTMLInputElement>('#git-credential-password')!
  await act(async () => setInput(input, 'test-draft'))
  request.mockRejectedValueOnce('failed')
  await act(async () => button(repositoryText('en', '获取令牌')).click())
  expect(host.querySelector('[data-notice-kind=error]')).toBeTruthy()
  expect(request).toHaveBeenCalledWith(
    'tokenPage',
    {
      account: { provider: 'github', host: 'github.com', source: 'keychain', login: 'alice' },
    },
    expect.any(AbortSignal),
  )
  request.mockResolvedValueOnce('classic')
  await act(async () => button(repositoryText('en', '获取令牌')).click())
  await act(async () => button(repositoryText('en', '经典令牌')).click())
  expect(request).toHaveBeenLastCalledWith(
    'tokenPage',
    {
      account: { provider: 'github', host: 'github.com', source: 'keychain', login: 'alice' },
      tokenEntry: 'classic',
    },
    expect.any(AbortSignal),
  )
  expect(input.value).toBe('test-draft')
  expect(api.gitSaveCredential).not.toHaveBeenCalled()
})
it('keeps both manual GitLab routes reachable after opening an instance-specific path', async () => {
  const app = await import('../../hosted/api')
  const request = vi
    .spyOn(app, 'hosted')
    .mockResolvedValueOnce('modern')
    .mockResolvedValueOnce('legacy')
    .mockResolvedValueOnce('modern')
  vi.spyOn(app, 'readHosted').mockResolvedValue({ revision: 1, accounts: [], groups: [] })
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([])
  await authentication('https://git.example.org:8443/', 'alice')
  for (const key of ['访问令牌', '获取令牌', '新版入口', '旧版入口'] as const) {
    const button = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === repositoryText('en', key),
    )
    expect(button, key).toBeDefined()
    await act(async () => button!.click())
  }
  expect(request.mock.calls.map(([, params]) => params.tokenEntry)).toEqual([
    undefined,
    'modern',
    'legacy',
  ])
  expect(host.textContent).toContain(repositoryText('en', '新版入口'))
})
it('keeps failed Git credentials scoped and binds only the real platform login when saving a token', async () => {
  const account = {
    provider: 'github' as const,
    host: 'github.com',
    gitUsername: 'alice',
    path: '/team/test.git',
    login: '',
    source: 'git' as const,
  }
  const base = {
    host: account.host,
    status: 'saved' as const,
    stored: true,
    username: 'alice',
    url: 'https://github.com/',
  }
  const scoped = { ...base, url: 'https://github.com' + account.path }
  vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
    accounts: [base, { ...scoped, username: 'other' }, scoped],
    helpers: [],
    globalHelpers: [],
  })
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([])
  const saveGit = vi.spyOn(api, 'gitSaveCredential').mockResolvedValue(undefined)
  const app = await import('../../hosted/api')
  const prior = {
    id: 'other',
    provider: account.provider,
    host: account.host,
    source: 'keychain' as const,
    login: 'alice',
  }
  const state = { revision: 1, accounts: [prior], groups: [] }
  const onLinked = vi.fn()
  vi.spyOn(app, 'readHosted').mockResolvedValue(state)
  const persist = vi.spyOn(app, 'saveHosted').mockResolvedValue(state)
  const request = vi.spyOn(app, 'hosted').mockResolvedValueOnce(null).mockResolvedValue({
    provider: account.provider,
    host: account.host,
    source: 'keychain',
    login: 'actual',
  })
  await act(async () =>
    renderer.render(
      <GitSettings root={null} authentication={{ account, onLinked }} onClose={() => {}} />,
    ),
  )
  const picker = host.querySelector(
    `.git-picker[aria-label="${t('git.settings.authentication')}"]`,
  )!
  expect(picker.textContent).toContain('alice/team/test.git')
  expect(picker.textContent).not.toContain('other')
  const password = host.querySelector<HTMLInputElement>('#git-credential-password')!
  expect(password.getAttribute('aria-label')).toBe(repositoryText('en', '访问令牌'))
  await act(async () => setInput(password, 'api-only'))
  await act(async () => save().click())
  expect(request).toHaveBeenLastCalledWith(
    'connect',
    { account: { provider: account.provider, host: account.host, login: '', source: 'keychain' } },
    expect.any(AbortSignal),
    'api-only',
  )
  expect(saveGit).not.toHaveBeenCalled()
  expect(onLinked).toHaveBeenCalledWith(expect.not.stringMatching(/^other$/))
  expect(persist.mock.calls[0][0].accounts).toEqual([
    prior,
    { ...prior, id: onLinked.mock.calls[0][0], login: 'actual' },
  ])
})
it.each(['github', 'gitlab', 'gitee'] as const)(
  'uses the SSH login for %s API checks and saves only a verified token in Git settings',
  async (provider) => {
    const identity = { host: provider + '.com', provider, login: 'alice' }
    const onClose = vi.fn()
    const onLinked = vi.fn()
    vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
      helpers: ['store'],
      globalHelpers: [],
      accounts: [],
    })
    let finish!: (accounts: (typeof identity)[]) => void
    vi.spyOn(api, 'gitSshAccounts').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const saveGit = vi.spyOn(api, 'gitSaveCredential').mockResolvedValue(undefined)
    const app = await import('../../hosted/api')
    const state = { revision: 1, accounts: [], groups: [] }
    vi.spyOn(app, 'readHosted').mockResolvedValue(state)
    const persist = vi.spyOn(app, 'saveHosted').mockResolvedValue(state)
    const request = vi
      .spyOn(app, 'hosted')
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce('auth')
      .mockResolvedValue({ ...identity, source: 'keychain' })
    await act(async () =>
      renderer.render(
        <GitSettings
          root={null}
          authentication={{ account: identity, onLinked }}
          onClose={onClose}
        />,
      ),
    )
    expect(host.textContent).toContain('SSH · ' + repositoryText('en', '加载中'))
    expect(authTabs()[1].getAttribute('aria-selected')).toBe('true')
    expect(host.textContent).not.toContain(t('diff.loading'))
    await act(async () => finish([identity, { ...identity, login: 'Alice' }]))
    const password = host.querySelector<HTMLInputElement>('#git-credential-password')!
    expect(
      password.closest('section')?.querySelector('.git-picker')?.getAttribute('aria-label'),
    ).toBe(t('git.settings.authentication'))
    expect(password.type).toBe('password')
    expect(password.value).toBe('')
    expect(host.textContent).toContain('alice')
    expect(host.textContent).toContain('SSH')
    expect(request).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledWith(
      'tokenPage',
      {
        account: { ...identity, source: 'keychain' },
      },
      expect.any(AbortSignal),
    )
    await act(async () => setInput(password, 'wrong-login'))
    await act(async () => save().click())
    expect(request).toHaveBeenCalledWith(
      'connect',
      { account: { ...identity, source: 'keychain' } },
      expect.any(AbortSignal),
      'wrong-login',
    )
    expect(host.querySelector('[data-notice-kind=error]')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
    await act(async () => setInput(password, '  correct-token  '))
    const test = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === t('git.auth.test'),
    )!
    await act(async () => test.click())
    expect(request).toHaveBeenLastCalledWith(
      'test',
      { account: { ...identity, source: 'keychain' } },
      expect.any(AbortSignal),
      'correct-token',
    )
    expect(persist).not.toHaveBeenCalled()
    await act(async () => save().click())
    expect(onLinked).toHaveBeenCalledWith(expect.any(String))
    expect(onClose).toHaveBeenCalledOnce()
    expect(persist.mock.calls[0][0].accounts).toEqual([
      { ...identity, source: 'keychain', id: onLinked.mock.calls[0][0] },
    ])
    expect(JSON.stringify(persist.mock.calls)).not.toContain('correct-token')
    expect(password.value).toBe('')
    expect(saveGit).not.toHaveBeenCalled()
  },
)

it('adds a Gitea instance without a saved identity and binds the verified login only after Save', async () => {
  const app = await import('../../hosted/api')
  const state = { revision: 0, accounts: [], groups: [] }
  const account = {
    provider: 'gitea' as const,
    host: 'git.lab:8443/Team',
    source: 'keychain' as const,
    login: '',
  }
  const resolved = { ...account, login: 'alice' }
  const request = vi.spyOn(app, 'hosted').mockResolvedValueOnce(null).mockResolvedValue(resolved)
  vi.spyOn(app, 'readHosted').mockResolvedValue(state)
  const write = vi.spyOn(app, 'saveHosted').mockResolvedValue(state)
  vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
    accounts: [],
    globalHelpers: [],
    helpers: [],
  })
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([])
  const saveGit = vi.spyOn(api, 'gitSaveCredential').mockResolvedValue(undefined)
  const onLinked = vi.fn()
  await act(async () =>
    renderer.render(
      <GitSettings
        root={null}
        authentication={{ account: { ...account, host: '' }, onLinked }}
        onClose={() => {}}
      />,
    ),
  )
  const server = host.querySelector<HTMLInputElement>(
    `[aria-label="${repositoryText('en', '服务地址')}"]`,
  )!
  const button = (text: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!
  const get = button(repositoryText('en', '获取令牌'))
  expect(get.disabled).toBe(true)
  await act(async () => setInput(server, 'http://git.lab:8443/Team'))
  expect(get.disabled).toBe(true)
  expect(request).not.toHaveBeenCalled()
  await act(async () => setInput(server, 'https://Git.Lab:8443/Team/'))
  await act(async () => get.click())
  expect(request).toHaveBeenCalledExactlyOnceWith('tokenPage', { account }, expect.any(AbortSignal))
  await act(async () => setInput(authPassword(), 'first-secret'))
  await act(async () => setInput(server, 'https://git.lab:8443/Team2'))
  expect(authPassword().value).toBe('')
  await act(async () => setInput(server, account.host))
  await act(async () => setInput(authPassword(), 'test-secret'))
  await act(async () => button(t('git.auth.test')).click())
  expect(request).toHaveBeenLastCalledWith(
    'test',
    { account },
    expect.any(AbortSignal),
    'test-secret',
  )
  expect(write).not.toHaveBeenCalled()
  await act(async () => save().click())
  expect(request).toHaveBeenLastCalledWith(
    'connect',
    { account },
    expect.any(AbortSignal),
    'test-secret',
  )
  expect(onLinked).toHaveBeenCalledWith(expect.any(String))
  expect(write.mock.calls[0][0].accounts).toEqual([{ ...resolved, id: onLinked.mock.calls[0][0] }])
  expect(saveGit).not.toHaveBeenCalled()
})

it.each(
  (['github', 'gitee', 'gitlab', 'gitea'] as const).flatMap((provider) =>
    [false, true].map((existing) => ({ provider, existing })),
  ),
)(
  'adds $provider through the shared account entry with existing accounts=$existing',
  async ({ provider, existing }) => {
    const app = await import('../../hosted/api')
    const prior = {
      id: 'prior',
      provider: 'github' as const,
      host: 'github.com',
      login: 'prior',
      source: 'keychain' as const,
    }
    const state = { revision: 0, accounts: existing ? [prior] : [], groups: [] }
    vi.spyOn(app, 'readHosted').mockResolvedValue(state)
    const write = vi.spyOn(app, 'saveHosted').mockResolvedValue(state)
    const hostName =
      provider === 'gitlab'
        ? 'git.lab:8443'
        : provider === 'gitea'
          ? 'git.lab:8443/Team'
          : provider + '.com'
    const request = vi
      .spyOn(app, 'hosted')
      .mockResolvedValue({ provider, host: hostName, login: 'new-user', source: 'keychain' })
    vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
      accounts: [],
      helpers: [],
      globalHelpers: [],
    })
    vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([])
    const saveGit = vi.spyOn(api, 'gitSaveCredential').mockResolvedValue(undefined)
    const onLinked = vi.fn()
    await act(async () =>
      renderer.render(<GitSettings root={null} authentication={{ onLinked }} onClose={() => {}} />),
    )
    await act(async () => authTabs()[1].click())
    const add = () =>
      [...document.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent?.trim() === repositoryText('en', '添加平台账号'),
      )!
    if (existing) {
      await act(async () => host.querySelector<HTMLButtonElement>('.git-picker')!.click())
    }
    await act(async () => add().click())
    const choices = host.querySelector(
      '[role=group][aria-label="' + repositoryText('en', '平台账号') + '"]',
    )!
    const buttons = [...choices.querySelectorAll<HTMLButtonElement>('button')]
    expect(buttons.map((button) => button.textContent)).toEqual([
      'GitHub',
      'Gitee',
      'GitLab',
      'Gitea',
    ])
    await act(async () => buttons[['github', 'gitee', 'gitlab', 'gitea'].indexOf(provider)].click())
    const server = host.querySelector<HTMLInputElement>(
      '[aria-label="' + repositoryText('en', '服务地址') + '"]',
    )
    if (provider === 'gitlab' || provider === 'gitea') {
      expect(server).not.toBeNull()
      expect(new URL(server!.placeholder).pathname).toBe(provider === 'gitlab' ? '/' : '/gitea')
      await act(async () => setInput(server!, 'https://' + hostName))
    } else expect(server).toBeNull()
    expect(request).not.toHaveBeenCalled()
    await act(async () => setInput(authPassword(), 'new-only-token'))
    const test = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === t('git.auth.test'),
    )!
    await act(async () => test.click())
    expect(request).toHaveBeenCalledExactlyOnceWith(
      'test',
      { account: { provider, host: hostName, login: '', source: 'keychain' } },
      expect.any(AbortSignal),
      'new-only-token',
    )
    expect(write).not.toHaveBeenCalled()
    expect(onLinked).not.toHaveBeenCalled()
    await act(async () => save().click())
    expect(request).toHaveBeenLastCalledWith(
      'connect',
      { account: { provider, host: hostName, login: '', source: 'keychain' } },
      expect.any(AbortSignal),
      'new-only-token',
    )
    const saved = write.mock.calls[0][0].accounts
    expect(saved).toHaveLength(existing ? 2 : 1)
    if (existing) expect(saved).toContainEqual(prior)
    expect(saved.at(-1)).toMatchObject({ provider, host: hostName, login: 'new-user' })
    expect(onLinked).toHaveBeenCalledWith(saved.at(-1)!.id)
    expect(saveGit).not.toHaveBeenCalled()
  },
)

it.each(['gitlab', 'gitea'] as const)(
  'clears token drafts when a new %s destination changes',
  async (provider) => {
    const app = await import('../../hosted/api')
    vi.spyOn(app, 'readHosted').mockResolvedValue({ revision: 0, accounts: [], groups: [] })
    const request = vi.spyOn(app, 'hosted')
    vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
      accounts: [],
      helpers: [],
      globalHelpers: [],
    })
    vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([])
    await act(async () =>
      renderer.render(
        <GitSettings
          root={null}
          authentication={{ account: { provider, host: '', login: '' }, onLinked: vi.fn() }}
          onClose={() => {}}
        />,
      ),
    )
    const server = host.querySelector<HTMLInputElement>(
      '[aria-label="' + repositoryText('en', '服务地址') + '"]',
    )!
    await act(async () => setInput(server, 'https://git.lab:8443'))
    await act(async () => setInput(authPassword(), 'first-host-only'))
    const current = host.querySelector<HTMLButtonElement>(
      '[role=group][aria-label="' + repositoryText('en', '平台账号') + '"] [aria-pressed=true]',
    )!
    await act(async () => current.click())
    expect(authPassword().value).toBe('first-host-only')
    await act(async () => setInput(server, 'https://GIT.LAB:8443/'))
    expect(authPassword().value).toBe('first-host-only')
    await act(async () => setInput(server, 'https://other.lab:8443'))
    expect(authPassword().value).toBe('')
    await act(async () => setInput(authPassword(), 'second-host-only'))
    const github = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'GitHub',
    )!
    await act(async () => github.click())
    expect(authPassword().value).toBe('')
    expect(request).not.toHaveBeenCalled()
  },
)

it('lets the user resolve an ambiguous git.* credential as Gitea across HTTPS and platform authentication', async () => {
  const app = await import('../../hosted/api')
  vi.spyOn(app, 'readHosted').mockResolvedValue({ revision: 0, accounts: [], groups: [] })
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([])
  const request = vi
    .spyOn(app, 'hosted')
    .mockResolvedValue({ provider: 'gitea', host: 'git.lab', login: 'alice' })
  const auth = await authentication('https://git.lab/', 'alias')
  const gitea = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Gitea')!
  await act(async () => gitea.click())
  expect(request).not.toHaveBeenCalled()
  await auth.test()
  expect(request).toHaveBeenCalledExactlyOnceWith(
    'test',
    {
      account: expect.objectContaining({
        provider: 'gitea',
        host: 'git.lab',
        source: 'git',
        gitUsername: 'alias',
      }),
    },
    expect.any(AbortSignal),
    undefined,
  )
  await act(async () => authTabs()[1].click())
  expect(authPassword().closest('section')!.querySelector('.git-picker')!.textContent).toContain(
    'Gitea',
  )
})
