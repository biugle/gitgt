import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { GitEnvironmentSettings } from '../git/components/GitEnvironmentSettings'
import { useTabs } from '../git/store/tabs'
import { GitSettings } from '../git/components/GitSettings'
import { GitSshSettings } from '../git/components/GitSshSettings'
import { t } from '../git/i18n'
import { api, type GitSshInfo } from '../git/lib/ipc'
import { useGit } from '../git/store/git'
import { useSettings } from '../git/store/settings'
import { editConfigFile } from './config-entry'

vi.mock('./config-entry', () => ({ editConfigFile: vi.fn().mockResolvedValue(undefined) }))
let host: HTMLDivElement, renderer: Root
const old = useSettings.getState()
const systemButtons = () =>
  [...host.querySelectorAll('button')].filter((b) => b.textContent === t('common.edit'))
const buttons = () => [
  ...host.querySelectorAll<HTMLButtonElement>(`button[data-tip^="${t('查看文件')} "]`),
]
function expectFileAction(button: HTMLButtonElement, name: string) {
  expect(button.textContent).toBe(name)
  expect(button.querySelector('svg')).toBeTruthy()
  expect(button.querySelector('button, [role="img"]')).toBeNull()
  expect(button.parentElement?.closest('button')).toBeNull()
  expect(button.getAttribute('aria-label')).toBe(t('查看文件') + ' ' + name)
  expect(button.dataset.tip).toBe(button.getAttribute('aria-label'))
  expect(host.textContent?.split(name)).toHaveLength(2)
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.body.appendChild(document.createElement('div'))
  renderer = createRoot(host)
  useSettings.setState({ builtinTextEditor: false })
  vi.mocked(editConfigFile).mockClear()
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useSettings.setState(old)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('reuses a single file action per Git configuration row and switches targets without adding controls', async () => {
  for (const method of ['loadPreferences', 'loadProjectPreferences', 'loadIdentity'] as const)
    vi.spyOn(useGit.getState(), method).mockResolvedValue(undefined)
  vi.spyOn(api, 'gitGlobalIdentity').mockResolvedValue({ name: '', email: '' })
  vi.spyOn(api, 'gitGlobalIgnore').mockResolvedValue('/example/ignore')
  const scopes = ['global', 'global-ignore', 'local', 'ignore']
  const prepare = vi
    .spyOn(api, 'gitPrepareConfig')
    .mockImplementation(async (_root, scope) => '/example/' + scope)
  const external = vi.spyOn(useTabs.getState(), 'openExternalFile').mockResolvedValue(undefined)
  const onClose = vi.fn()
  await act(async () => renderer.render(<GitSettings root="/example" onClose={onClose} />))
  const count = host.querySelectorAll('button').length
  expect(buttons()).toHaveLength(0)
  expect(systemButtons()).toHaveLength(4)
  expect(host.textContent).toContain(t('git.settings.chooseFile'))
  expect(host.querySelector('p[title="/example/ignore"]')?.textContent).toBe('/example/ignore')
  for (const button of systemButtons()) await act(async () => button.click())
  expect(prepare.mock.calls).toEqual(scopes.map((scope) => ['/example', scope]))
  expect(external.mock.calls.map(([path]) => path)).toEqual(
    scopes.map((scope) => '/example/' + scope),
  )
  expect(onClose).toHaveBeenCalledTimes(4)
  expect(editConfigFile).not.toHaveBeenCalled()
  await act(async () => useSettings.setState({ builtinTextEditor: true }))
  expect(buttons()).toHaveLength(4)
  expect(systemButtons()).toHaveLength(0)
  expect(host.querySelectorAll('button')).toHaveLength(count)
  const names = [
    t('git.settings.editGlobal'),
    '/example/ignore',
    t('git.settings.editLocal'),
    t('git.settings.editIgnore'),
  ]
  for (const [i, button] of buttons().entries()) {
    expect(button.disabled).toBe(false)
    expectFileAction(button, names[i])
    await act(async () => {
      button.querySelector('svg')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
  }
  await vi.waitFor(() => expect(editConfigFile).toHaveBeenCalledTimes(4))
  expect(vi.mocked(editConfigFile).mock.calls.map(([scope, root]) => [scope, root])).toEqual(
    scopes.map((scope) => [scope, '/example']),
  )
  expect(external).toHaveBeenCalledTimes(4)
  expect(onClose).toHaveBeenCalledTimes(4)
  await act(async () => {
    buttons()[0].click()
    useSettings.setState({ builtinTextEditor: false })
  })
  expect(editConfigFile).toHaveBeenCalledTimes(4)
  await act(async () => useSettings.setState({ builtinTextEditor: true }))
  await act(async () => renderer.render(<GitSettings key="global" root={null} onClose={vi.fn()} />))
  expect(buttons().filter((button) => !button.disabled)).toHaveLength(2)
  const choose = vi.spyOn(api, 'gitChooseGlobalIgnore').mockResolvedValue('/other path/ignore')
  const clear = vi.spyOn(api, 'gitClearGlobalIgnore').mockResolvedValue('')
  const update = [...host.querySelectorAll('button')].find((b) => b.textContent === t('更新'))!
  await act(async () => update.click())
  expect(choose).toHaveBeenCalledOnce()
  expectFileAction(buttons()[1], '/other path/ignore')
  expect(host.textContent).not.toContain('/example/ignore')
  await act(async () =>
    host
      .querySelector<HTMLButtonElement>(`[aria-label="${t('git.settings.clearIgnore')}"]`)!
      .click(),
  )
  expect(clear).toHaveBeenCalledOnce()
  expect(buttons().filter((button) => !button.disabled)).toHaveLength(1)
  expect(editConfigFile).toHaveBeenCalledTimes(4)
  vi.mocked(api.gitGlobalIgnore).mockResolvedValue('')
  await act(async () => renderer.render(<GitSettings key="unset" root={null} onClose={vi.fn()} />))
  expect(buttons().filter((button) => !button.disabled)).toHaveLength(1)
  expect(host.textContent).toContain(t('git.settings.chooseFile'))
})

it('routes the credential helper’s existing global config action through the same preference', async () => {
  const app = await import('../hosted/api')
  vi.spyOn(app, 'readHosted').mockResolvedValue({ revision: 1, accounts: [], groups: [] })
  vi.spyOn(api, 'gitSshAccounts').mockResolvedValue([])
  vi.spyOn(api, 'gitAuthentication').mockResolvedValue({
    accounts: [],
    helpers: [],
    globalHelpers: [],
  })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const external = vi.spyOn(useTabs.getState(), 'openExternalFile').mockResolvedValue(undefined)
  const prepare = vi.spyOn(api, 'gitPrepareConfig').mockResolvedValue('/demo/global')
  const onClose = vi.fn()
  await act(async () =>
    renderer.render(
      <GitEnvironmentSettings
        active
        root={null}
        onClose={onClose}
        showNotice={vi.fn()}
        dismissNotice={vi.fn()}
      />,
    ),
  )
  expect(systemButtons()).toHaveLength(1)
  expect(buttons()).toHaveLength(0)
  await act(async () => systemButtons()[0].click())
  expect(prepare).toHaveBeenCalledWith(null, 'global')
  expect(external).toHaveBeenCalledWith('/demo/global')
  expect(onClose).toHaveBeenCalledOnce()
  const count = host.querySelectorAll('button').length
  await act(async () => useSettings.setState({ builtinTextEditor: true }))
  expect(host.querySelectorAll('button')).toHaveLength(count)
  expect(systemButtons()).toHaveLength(0)
  expect(buttons()).toHaveLength(1)
  expectFileAction(buttons()[0], t('git.settings.editGlobal'))
  await act(async () => buttons()[0].click())
  await vi.waitFor(() =>
    expect(editConfigFile).toHaveBeenCalledWith('global', null, expect.any(Function)),
  )
  expect(external).toHaveBeenCalledOnce()
  expect(onClose).toHaveBeenCalledOnce()
})

it('edits the currently resolved SSH config only, never a key or an unconfirmed path draft', async () => {
  const info: GitSshInfo = {
    global: {
      command: 'ssh -F /demo/config',
      paths: { keyPath: '/demo/key', configPath: '/demo/config' },
    },
    effectiveCommand: 'ssh -F /demo/config',
    environmentOverride: false,
    configPath: '/demo/config',
    keys: [],
    hosts: [],
  }
  const render = (locked: boolean) =>
    act(async () =>
      renderer.render(<GitSshSettings root={null} info={info} locked={locked} run={vi.fn()} />),
    )
  await render(false)
  expect(buttons()).toHaveLength(0)
  const pickerLabels = (name: string) =>
    [...host.querySelectorAll('button')].filter((b) => b.textContent === name)
  expect(pickerLabels(t('git.ssh.browse'))).toHaveLength(2)
  expect(pickerLabels(t('更新'))).toHaveLength(0)
  const chooser = host.querySelector(
    'input[aria-label="' + t('git.ssh.configFile') + '"]',
  )!.parentElement!
  const count = chooser.querySelectorAll('button').length
  await act(async () => useSettings.setState({ builtinTextEditor: true }))
  expect(chooser.querySelectorAll('button')).toHaveLength(count)
  expect(pickerLabels(t('更新'))).toHaveLength(2)
  expect(buttons()).toHaveLength(1)
  expect(buttons()[0].closest('dd')).toBeTruthy()
  expectFileAction(buttons()[0], '/demo/config')
  expect(chooser.parentElement?.querySelector('[role=img]')).toBeTruthy()
  await act(async () => buttons()[0].click())
  await vi.waitFor(() =>
    expect(editConfigFile).toHaveBeenCalledWith('ssh', null, expect.any(Function)),
  )
  await render(true)
  expect(buttons()[0].disabled).toBe(true)
  await render(false)
  await act(async () =>
    host.querySelector<HTMLButtonElement>(`[aria-label="${t('git.ssh.clearConfig')}"]`)!.click(),
  )
  expect(buttons()[0].disabled).toBe(true)
  expect(host.textContent).toContain(t('git.ssh.browse'))
})
