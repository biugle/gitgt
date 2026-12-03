import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitGlobalSettings } from './GitGlobalSettings'
import { api } from '../lib/ipc'
import { useGit } from '../store/git'
import { GitSettingsSaveContext, type SettingsSaveAction } from './GitSettingsSave'
it('shows only switches and leaves existing non-boolean Git modes unchanged until edited', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useGit.setState({ busy: null })
  vi.spyOn(api, 'gitGlobalConfiguration').mockResolvedValue({
    options: {
      'merge.log': '10',
      'merge.ff': 'only',
      'pull.rebase': 'merges',
      'core.autocrlf': 'input',
    },
    aliases: [],
    rewrites: [],
    helpers: [],
    systemLongpaths: '',
  })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const save = vi.spyOn(api, 'gitSetGlobalOption').mockResolvedValue(undefined)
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
  try {
    await act(async () =>
      renderer.render(
        <GitSettingsSaveContext.Provider value={register}>
          <GitGlobalSettings root={null} />
        </GitSettingsSaveContext.Provider>,
      ),
    )
    const controls = [
      ...host
        .querySelector('section')!
        .querySelectorAll('button[role="switch"],button[aria-haspopup]'),
    ]
    const kinds = controls.map((button) =>
      button.getAttribute('role') === 'switch' ? 'switch' : 'select',
    )
    expect(kinds).toEqual(Array(11).fill('switch'))
    expect(controls.map((button) => button.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
      'false',
      'true',
      'true',
      'false',
      'false',
      'true',
      'true',
      'false',
      'true',
    ])
    await act(async () => (controls[5] as HTMLButtonElement).click())
    await act(async () => {
      await saveAction!()
    })
    expect(save).toHaveBeenCalledExactlyOnceWith('fetch.prune', 'true', 'global')
    const advanced = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === 'Compatibility',
    )!
    await act(async () => advanced.click())
    expect(
      [...host.querySelectorAll('button[role="switch"]')].map((button) =>
        button.getAttribute('aria-checked'),
      ),
    ).toEqual(['true', 'true', 'true', 'true'])
    const ssl = [...host.querySelectorAll<HTMLButtonElement>('button[role="switch"]')].find(
      (button) =>
        button.getAttribute('aria-label')?.startsWith('Disable SSL certificate validation'),
    )!
    expect(ssl.getAttribute('aria-checked')).toBe('true')
    await act(async () => {
      await saveAction!()
    })
    expect(save).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
