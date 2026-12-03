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
  expect(patch).toHaveBeenCalledWith(expect.objectContaining({ gitAutoRefresh: !initialEnabled }))
  expect(patch).toHaveBeenCalledWith(expect.objectContaining({ gitDiffPreviewBytes: 144 * 1024 }))
  expect(useUi.getState().toast).toHaveBeenLastCalledWith(t('git.settings.saved'), 'success')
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
  expect(useUi.getState().toast).toHaveBeenLastCalledWith(t('git.settings.saveFailed'), 'error')
  expect(useUi.getState().toast).not.toHaveBeenCalledWith(t('git.settings.saved'), 'success')
  await act(async () => save().click())
  expect(patch).toHaveBeenCalledTimes(2)
  expect(useUi.getState().toast).toHaveBeenLastCalledWith(t('git.settings.saved'), 'success')
})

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
  expect(api.gitSetProjectPreferences).toHaveBeenCalledOnce()
  expect(useUi.getState().toast).toHaveBeenLastCalledWith(t('git.settings.saveFailed'), 'error')
  expect(useUi.getState().toast).not.toHaveBeenCalledWith(t('git.settings.saved'), 'success')
})
