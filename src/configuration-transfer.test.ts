import { afterEach, expect, it, vi } from 'vitest'
import { api, nativeCall } from './lib/api'
import { DEFAULT_PREFERENCES } from './lib/settings'
import { normalizeWorkspace } from './lib/workspace'
import { createConfigurationTransfer } from './configuration-transfer'
import {
  applyStagedActionEnvironmentImport,
  stageActionEnvironmentImport,
} from './lib/action-environment-api'
import type { WorkspaceShell } from './workspace-shell'

vi.mock('./lib/api', async (original) => ({
  ...(await original<typeof import('./lib/api')>()),
  native: true,
  nativeCall: vi.fn(),
}))
vi.mock('./shared/notice', () => ({ notify: vi.fn() }))
afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.mocked(nativeCall).mockReset()
})

const gitPreferences = { 'user.name': 'Demo' }
const variables = { global: [{ name: 'COLOR', value: 'blue' }], projects: [] }
const revisions = { globalRevision: 'initial', projects: [] }

function mount() {
  const root = document.createElement('div')
  document.body.append(root)
  const workspace = normalizeWorkspace(DEFAULT_PREFERENCES.workspace)
  const error = vi.fn()
  const save = vi.fn(async () => true)
  vi.spyOn(api, 'loadPreferences').mockResolvedValue(DEFAULT_PREFERENCES)
  vi.spyOn(api, 'mergeWorkspace').mockResolvedValue(workspace)
  vi.spyOn(api, 'importSettingsFile').mockResolvedValue({
    preferences: {},
    format: 'appbox.preferences',
    gitPreferences,
    actionEnvironments: variables,
  })
  vi.spyOn(api, 'importGitPreferences').mockResolvedValue(undefined)
  vi.spyOn(api, 'exportGitPreferences').mockResolvedValue(gitPreferences)
  vi.spyOn(api, 'exportSettings').mockResolvedValue(false)
  const transfer = createConfigurationTransfer({
    root,
    t: (key) => key,
    render,
    platform: 'macos',
    preferences: () => DEFAULT_PREFERENCES,
    pendingSave: async () => {},
    loadFailed: () => false,
    save,
    repositoryShell: { state: workspace, error } as unknown as WorkspaceShell,
  })
  function render() {
    root.innerHTML =
      '<input name="exportGit" type="checkbox" checked><button data-export></button><button data-import-file></button>' +
      transfer.dialog()
    transfer.bind()
    root.querySelector('dialog')?.addEventListener('cancel', transfer.close)
  }
  render()
  const input = (name: string) => root.querySelector<HTMLInputElement>(`[name=${name}]`)!
  const click = (key: string) => root.querySelector<HTMLButtonElement>(`[data-${key}]`)!.click()
  const idle = () => vi.waitFor(() => expect(transfer.busy).toBe(false))
  return { root, render, input, click, idle, save, error }
}

it('exports only the Git fields selected before the first repaint', async () => {
  const { input, click, render, idle } = mount()
  for (const include of [false, true, false]) {
    input('exportGit').click()
    render()
    expect(input('exportGit').checked).toBe(include)
    click('export')
    expect(input('exportGit').disabled).toBe(true)
    await idle()
    expect(vi.mocked(api.exportSettings).mock.lastCall?.[0].gitPreferences).toEqual(
      include ? gitPreferences : undefined,
    )
  }
  expect(api.exportGitPreferences).toHaveBeenCalledOnce()
  expect(api.exportSettings).toHaveBeenCalledTimes(3)
})

it('preserves Git opt-out and retries a failed environment write against its original preview', async () => {
  const { root, render, input, click, idle, save, error } = mount()
  const call = vi.mocked(nativeCall)
  call
    .mockResolvedValueOnce(revisions)
    .mockRejectedValueOnce(new Error('conflict'))
    .mockResolvedValueOnce(revisions)
  click('import-file')
  await idle()
  input('importGit').click()
  render()
  click('dialog-apply')
  expect(input('importGit').disabled).toBe(true)
  expect(
    root.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true })),
  ).toBe(false)
  await idle()
  expect(error).toHaveBeenCalledOnce()
  expect(save).not.toHaveBeenCalled()
  expect(input('importGit').checked).toBe(false)
  click('dialog-apply')
  await idle()
  expect(call.mock.calls.slice(1)).toEqual(
    Array(2).fill(['git_import_action_environments', { transfer: variables, revisions }]),
  )
  expect(api.importGitPreferences).not.toHaveBeenCalled()
  expect(save).toHaveBeenCalledOnce()
  expect(root.querySelector('dialog')).toBeNull()
  click('import-file')
  await idle()
  expect(input('importGit').checked).toBe(true)
})

it('retires only the successfully applied preview even when the same document is staged again', async () => {
  const data = {}
  let finish!: () => void
  const newer = { ...revisions, globalRevision: 'new' }
  const call = vi.mocked(nativeCall)
  call
    .mockResolvedValueOnce(revisions)
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValueOnce(newer)
  await stageActionEnvironmentImport(data, variables, true)
  const applying = applyStagedActionEnvironmentImport(data, true)
  await stageActionEnvironmentImport(data, variables, true)
  finish()
  await applying
  await applyStagedActionEnvironmentImport(data, true)
  await applyStagedActionEnvironmentImport(data, true)
  expect(call).toHaveBeenCalledTimes(4)
  expect(call).toHaveBeenLastCalledWith('git_import_action_environments', {
    transfer: variables,
    revisions: newer,
  })
})
