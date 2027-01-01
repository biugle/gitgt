import { afterEach, expect, it, vi } from 'vitest'
import { editConfigFile } from './features/editor/config-entry'
import { nativeCall } from './lib/api'
import { DEFAULT_PREFERENCES } from './lib/settings'
import { bindAppearanceControls, renderSettings } from './views/settings'

vi.mock('./lib/api', () => ({
  native: true,
  api: {},
  nativeCall: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('./features/editor/config-entry', () => ({ editConfigFile: vi.fn() }))

const preferencesPath = '/test/a & b/"config"/preferences.json'
function about(
  root: HTMLElement,
  builtinTextEditor: boolean,
  loadFailed = false,
  signal?: AbortSignal,
) {
  const preferences = { ...DEFAULT_PREFERENCES, builtinTextEditor, locale: 'en' as const }
  root.innerHTML = renderSettings({
    preferences,
    info: {
      name: 'GitGT',
      version: '0.1.0',
      platform: 'macos',
      architecture: 'aarch64',
      debug: false,
      updatesReady: false,
      preferencesPath,
    },
    section: 'about',
    loadFailed,
    updateState: 'idle',
    updateVersion: '',
    updateNotes: '',
    updateProgress: '',
    transferBusy: false,
    configurationUrl: '',
  })
  bindAppearanceControls(root, preferences, vi.fn(), undefined, signal)
  return {
    path: root.querySelector<HTMLElement>('[data-preferences-path]')!,
    log: root.querySelector<HTMLButtonElement>('[data-view-error-log]')!,
  }
}

afterEach(() => {
  document.body.replaceChildren()
  vi.clearAllMocks()
})

it('reuses the About path and log controls across preference changes and load failures', async () => {
  const root = document.createElement('div')
  document.body.append(root)
  for (const [enabled, failed] of [
    [false, false],
    [true, false],
    [true, true],
    [false, true],
    [false, false],
  ] as const) {
    const { path, log } = about(root, enabled, failed)
    const editing = enabled && !failed
    expect(root.querySelectorAll('.settings-heading button')).toHaveLength(1)
    expect(path.closest('.setting-row')!.querySelectorAll('button, [role="button"]')).toHaveLength(
      1,
    )
    expect(path.textContent).toBe(preferencesPath)
    expect(path.getAttribute('role')).toBe('button')
    expect(path.tabIndex).toBe(0)
    expect(path.dataset.tip).toContain(preferencesPath)
    expect(path.dataset.tip).toContain(editing ? 'View settings file' : 'Double-click to show')
    expect(path.getAttribute('aria-label')).toContain(preferencesPath)
    expect(log.textContent).toBe(editing ? 'error.log' : 'View error log (error.log)')
    expect(log.matches(':disabled')).toBe(false)
    expect(log.getAttribute('aria-label')).toBe('View error log (error.log)')
    expect(log.dataset.tip).toBe(
      editing ? 'View error log (error.log)' : 'Show error log in folder',
    )
    for (const control of [path, log]) {
      expect(control.firstChild instanceof SVGElement).toBe(editing)
    }
    path.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await vi.dynamicImportSettled()
    expect(editConfigFile).toHaveBeenCalledTimes(editing ? 1 : 0)
    expect(nativeCall).not.toHaveBeenCalled()
    path.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))
    path.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
    ;(log.firstElementChild ?? log).dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1 }),
    )
    await vi.dynamicImportSettled()
    expect(vi.mocked(editConfigFile).mock.calls).toEqual(
      editing
        ? [
            ['preferences', null],
            ['error-log', null],
          ]
        : [],
    )
    expect(vi.mocked(nativeCall).mock.calls).toEqual(
      editing ? [] : [['reveal_preferences'], ['reveal_error_log']],
    )
    vi.clearAllMocks()
  }
})

it('lets users select and copy the full path, then open it from the leading icon', async () => {
  const root = document.createElement('div')
  document.body.append(root)
  const { path } = about(root, true)
  const selection = window.getSelection()!
  selection.selectAllChildren(path)
  path.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  await vi.dynamicImportSettled()
  expect(selection.toString()).toBe(preferencesPath)
  expect(editConfigFile).not.toHaveBeenCalled()
  selection.removeAllRanges()
  path.querySelector('svg')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  await vi.dynamicImportSettled()
  expect(editConfigFile).toHaveBeenCalledExactlyOnceWith('preferences', null)
})

it('allows keyboard and assistive path activation without IME, repeats or stale async opens', async () => {
  const controller = new AbortController()
  const root = document.createElement('div')
  const { path, log } = about(root, true, false, controller.signal)
  const press = (key: string, extra: KeyboardEventInit = {}) =>
    path.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }),
    )
  press('Enter', { isComposing: true })
  press(' ', { keyCode: 229 })
  press('Enter', { repeat: true })
  press(' ', { ctrlKey: true })
  expect(press('Enter')).toBe(false)
  expect(press(' ')).toBe(false)
  path.click()
  await vi.dynamicImportSettled()
  expect(editConfigFile).toHaveBeenCalledTimes(3)
  expect(editConfigFile).toHaveBeenCalledWith('preferences', null)
  log.click()
  const next = about(root, false)
  await vi.dynamicImportSettled()
  next.path.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(nativeCall).toHaveBeenCalledWith('reveal_preferences')
  about(root, true, false, controller.signal).path.click()
  controller.abort()
  await vi.dynamicImportSettled()
  expect(editConfigFile).toHaveBeenCalledTimes(3)
})
