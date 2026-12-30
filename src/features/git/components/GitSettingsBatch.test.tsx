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
  expect(patch).toHaveBeenCalledWith(expect.objectContaining({ gitDiffPreviewBytes: 144 * 1024 }), {
    notifyOnError: false,
  })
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
