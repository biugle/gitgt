import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitSshSettings } from './GitSshSettings'
import { GitSettingsSaveContext, type SettingsSaveAction } from './GitSettingsSave'
import { api, type GitSshInfo } from '../lib/ipc'
import { applyLocale, t } from '../i18n'

it('clears SSH choices independently as drafts and saves defaults only after both are cleared', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const info: GitSshInfo = {
    global: {
      command: 'ssh -i /demo/key -F /demo/config',
      paths: { keyPath: '/demo/key', configPath: '/demo/config' },
    },
    effectiveCommand: 'ssh -i /demo/key -F /demo/config',
    environmentOverride: false,
    executablePath: '/demo/bin/ssh',
    agentSocket: '/demo/agent.sock',
    agentStatus: 'empty',
    configPath: '/demo/config',
    keys: [],
    hosts: [],
  }
  const save = vi.spyOn(api, 'gitSetSshPaths').mockResolvedValue(undefined)
  const run = async (operation: () => Promise<unknown>) => {
    await operation()
    return true
  }
  let saveAction: SettingsSaveAction | undefined
  const register = (_id: string, action: SettingsSaveAction) => {
    saveAction = action
    return () => {
      saveAction = undefined
    }
  }
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  const render = (locked = false) =>
    renderer.render(
      <GitSettingsSaveContext.Provider value={register}>
        <GitSshSettings root={null} info={info} locked={locked} run={run} />
      </GitSettingsSaveContext.Provider>,
    )
  const clear = (kind: 'Key' | 'Config') =>
    host.querySelector<HTMLButtonElement>(`[aria-label="${t(`git.ssh.clear${kind}`)}"]`)
  const input = (kind: 'keyFile' | 'configFile') =>
    host.querySelector<HTMLInputElement>(`input[aria-label="${t(`git.ssh.${kind}`)}"]`)!
  try {
    await act(async () => render(true))
    expect(clear('Key')!.disabled).toBe(true)
    expect(clear('Config')!.disabled).toBe(true)
    for (const kind of ['keyFile', 'configFile'] as const) {
      const field = input(kind)
      const label = host.querySelector<HTMLLabelElement>(`label[for="${field.id}"]`)!
      expect(label.textContent).toBe(t(`git.ssh.${kind}`))
      const help = label.parentElement!.querySelector<HTMLElement>('[data-tip]')!
      help.focus()
      help.click()
      expect(document.activeElement).toBe(help)
      expect(save).not.toHaveBeenCalled()
    }
    await act(async () => render())
    await act(async () => clear('Key')!.click())
    expect(input('keyFile').value).toBe('')
    expect(input('configFile').value).toBe('/demo/config')
    expect(clear('Key')).toBeNull()
    // Effective values must not follow unsaved edits.
    for (const value of [
      '/demo/bin/ssh',
      '/demo/key',
      '/demo/config',
      '/demo/agent.sock',
      t('SSH代理无密钥'),
    ])
      expect(host.textContent).toContain(value)
    expect(save).not.toHaveBeenCalled()
    await act(async () => saveAction!())
    expect(save).toHaveBeenLastCalledWith(
      { keyPath: '', configPath: '/demo/config' },
      info.global.command,
    )
    await act(async () => clear('Config')!.click())
    expect(input('configFile').value).toBe('')
    expect(clear('Config')).toBeNull()
    expect(input('configFile').placeholder).toBe('~/.ssh/config')
    expect(host.textContent).toContain('/demo/config')
    expect(save).toHaveBeenCalledOnce()
    await act(async () => saveAction!())
    expect(save).toHaveBeenLastCalledWith({ keyPath: '', configPath: '' }, info.global.command)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('distinguishes unknown overrides and missing files from the agent identity list without exposing commands', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  const base: GitSshInfo = {
    global: { command: 'custom private arguments', paths: null },
    effectiveCommand: 'custom private arguments',
    environmentOverride: false,
    configPath: '/unused/config',
    configExists: true,
    keys: [],
    hosts: [],
  }
  const render = (info: GitSshInfo) =>
    act(async () =>
      renderer.render(<GitSshSettings root={null} info={info} locked={false} run={vi.fn()} />),
    )
  try {
    for (const [status, key] of [
      ['unavailable', 'SSH代理未连接'],
      ['empty', 'SSH代理无密钥'],
      ['unknown', 'SSH代理状态未知'],
    ] as const) {
      await render({ ...base, agentStatus: status })
      expect(host.textContent).toContain(t(key))
      expect(host.textContent).toContain(t('无法确认路径'))
      expect(host.textContent).not.toContain('private arguments')
      expect(host.textContent).not.toContain(base.configPath)
    }
    const defaults = {
      ...base,
      global: { command: '', paths: { keyPath: '', configPath: '' } },
      configExists: false,
      keys: ['256 SHA256:fixture'],
      agentStatus: 'loaded' as const,
    }
    await render(defaults)
    expect(host.textContent).toContain(defaults.keys[0])
    expect(host.textContent).toContain(defaults.configPath)
    expect(host.textContent).toContain(t('未找到配置文件'))
    await render({ ...defaults, environmentOverride: true, executablePath: '/known/ssh' })
    expect(host.textContent).toContain('/known/ssh')
    expect(host.textContent).not.toContain(defaults.configPath)
    expect(host.textContent).not.toContain(t('未找到配置文件'))
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
