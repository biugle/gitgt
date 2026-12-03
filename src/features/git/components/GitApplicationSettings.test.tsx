import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitApplicationSettings } from './GitApplicationSettings'
import { GitSettingsSaveContext, type SettingsSaveAction } from './GitSettingsSave'
import { receiveGitSettings } from '../store/settings'
import { api } from '../../../lib/api'
import { DEFAULT_PREFERENCES } from '../../../lib/settings'
import { applyLocale, currentLocale } from '../i18n'

it('saves the chosen Git language through the shared preference boundary without changing shell language', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.documentElement.lang = 'zh-CN'
  receiveGitSettings({ ...DEFAULT_PREFERENCES, locale: 'zh-CN', gitLocale: 'en' })
  const save = vi.spyOn(api, 'patchPreferences').mockImplementation(async (patch) => ({
    ...DEFAULT_PREFERENCES,
    locale: 'zh-CN',
    ...patch,
  }))
  let action: SettingsSaveAction | undefined
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitSettingsSaveContext.Provider
          value={(_id, save) => {
            action = save
            return () => {}
          }}
        >
          <GitApplicationSettings />
        </GitSettingsSaveContext.Provider>,
      ),
    )
    const language = host.querySelector<HTMLButtonElement>('button[aria-label="Git language"]')!
    expect(language.textContent).toContain('English')
    await act(async () => language.click())
    const follow = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Follow application language',
    )!
    expect(follow).toBeDefined()
    await act(async () => follow.click())
    expect(save).not.toHaveBeenCalled()
    await act(async () => {
      await action!()
    })
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ gitLocale: 'system' }))
    expect(currentLocale()).toBe('zh-CN')
    expect(document.documentElement.lang).toBe('zh-CN')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    applyLocale('en')
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
