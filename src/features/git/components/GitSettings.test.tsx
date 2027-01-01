import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitSettings } from './GitSettings'
import { api } from '../lib/ipc'
import { useGit } from '../store/git'
import { useTabs } from '../store/tabs'
import { applyLocale, t } from '../i18n'
it('offers only a chooser for unset global ignore, preserves cancellation and enables system editing after selection', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  vi.spyOn(useGit.getState(), 'loadPreferences').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitGlobalIdentity').mockResolvedValue({ name: '', email: '' })
  vi.spyOn(api, 'gitGlobalIgnore').mockResolvedValue('')
  vi.spyOn(api, 'gitClearGlobalIgnore').mockResolvedValue('')
  const choose = vi
    .spyOn(api, 'gitChooseGlobalIgnore')
    .mockResolvedValueOnce(null)
    .mockResolvedValue('/demo/global ignore.txt')
  vi.spyOn(api, 'gitPrepareConfig').mockResolvedValue('/demo/global ignore.txt')
  const open = vi.spyOn(useTabs.getState(), 'openExternalFile').mockResolvedValue(undefined)
  const onClose = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitSettings root={null} onClose={onClose} />))
    const row = [...host.querySelectorAll('section')].find(
      (section) => section.querySelector('h3')?.textContent === t('git.settings.globalConfig'),
    )!.lastElementChild!.lastElementChild!
    expect(row.querySelectorAll('button')).toHaveLength(1)
    expect(row.textContent).toContain(t('git.settings.chooseFile'))
    await act(async () => row.querySelector<HTMLButtonElement>('button')!.click())
    expect(row.querySelectorAll('button')).toHaveLength(1)
    await act(async () => row.querySelector<HTMLButtonElement>('button')!.click())
    expect(choose).toHaveBeenCalledTimes(2)
    expect(row.textContent).toContain('/demo/global ignore.txt')
    expect(row.textContent).toContain(t('common.edit'))
    expect(row.textContent).toContain(t('git.settings.chooseFile'))
    expect(row.querySelectorAll('button')).toHaveLength(3)
    await act(async () => row.querySelectorAll<HTMLButtonElement>('button')[1].click())
    expect(api.gitPrepareConfig).toHaveBeenCalledWith(null, 'global-ignore')
    expect(open).toHaveBeenCalledWith('/demo/global ignore.txt')
    expect(onClose).toHaveBeenCalledOnce()
    await act(async () =>
      row
        .querySelector<HTMLButtonElement>(`[aria-label="${t('git.settings.clearIgnore')}"]`)!
        .click(),
    )
    expect(api.gitClearGlobalIgnore).toHaveBeenCalledOnce()
    expect(row.querySelectorAll('button')).toHaveLength(1)
    expect(row.textContent).not.toContain('/demo/global ignore.txt')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
