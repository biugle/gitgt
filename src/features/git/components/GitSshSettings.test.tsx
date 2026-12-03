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
    configPath: '/demo/default-config',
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
    host.querySelector<HTMLInputElement>(`[aria-label="${t(`git.ssh.${kind}`)}"]`)!
  try {
    await act(async () => render(true))
    expect(clear('Key')!.disabled).toBe(true)
    expect(clear('Config')!.disabled).toBe(true)
    await act(async () => render())
    await act(async () => clear('Key')!.click())
    expect(input('keyFile').value).toBe('')
    expect(input('configFile').value).toBe('/demo/config')
    expect(clear('Key')).toBeNull()
    expect(save).not.toHaveBeenCalled()
    await act(async () => saveAction!())
    expect(save).toHaveBeenLastCalledWith(
      { keyPath: '', configPath: '/demo/config' },
      info.global.command,
    )
    await act(async () => clear('Config')!.click())
    expect(input('configFile').value).toBe('')
    expect(clear('Config')).toBeNull()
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
