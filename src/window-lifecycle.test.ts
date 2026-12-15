import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import config from '../app.config.json'
import { DEFAULT_PREFERENCES } from './lib/settings'

type CloseEvent = { preventDefault(): void }
let requestClose: ((event: CloseEvent) => Promise<void>) | undefined
let dispose: (() => void) | undefined
const save = vi.fn()
const destroy = vi.fn()
const menu = vi.fn()
const dock = vi.fn()

beforeEach(() => {
  vi.resetModules()
  requestClose = undefined
  save.mockReset().mockResolvedValue(undefined)
  destroy.mockReset().mockResolvedValue(undefined)
  location.hash = ''
  document.body.innerHTML = '<div id="app"></div>'
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }))
  vi.stubGlobal('CSS', { escape: (text: string) => text })
  vi.doMock('@tauri-apps/api/event', () => ({ listen: async () => vi.fn() }))
  vi.doMock('@tauri-apps/api/window', () => ({
    getCurrentWindow: () => ({
      setTheme: vi.fn().mockResolvedValue(undefined),
      destroy,
      onCloseRequested: async (handler: typeof requestClose) => {
        requestClose = handler
        return vi.fn()
      },
    }),
  }))
  vi.doMock('./lib/api', () => ({
    native: true,
    api: {
      syncTabs: async () => {},
      info: async () => ({
        name: config.name,
        version: config.version,
        platform: 'macos',
        architecture: 'aarch64',
        debug: false,
        updatesReady: false,
      }),
      loadPreferences: async () => ({ ...DEFAULT_PREFERENCES, locale: 'zh-CN' }),
      savePreferences: save,
      patchPreferences: save,
      flushPreferences: async () => {},
      syncNativeMenu: menu.mockReset().mockResolvedValue(undefined),
      syncDockRecentProjects: dock.mockReset().mockResolvedValue(undefined),
    },
  }))
})
afterEach(() => {
  dispose?.()
  dispose = undefined
  vi.doUnmock('./lib/api')
  vi.doUnmock('./repository-copy')
  vi.doUnmock('@tauri-apps/api/window')
  vi.doUnmock('@tauri-apps/api/event')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function boot() {
  dispose = (await import('./main')).disposeApplication
  await vi.waitFor(() => expect(requestClose).toBeTypeOf('function'))
  await vi.waitFor(() => expect(document.querySelector('[data-shell-settings]')).not.toBeNull())
  document.querySelector<HTMLButtonElement>('[data-shell-settings]')!.click()
  await vi.waitFor(() =>
    expect(document.querySelector('[data-section="appearance"]')).not.toBeNull(),
  )
}

it('waits for pending saves and coalesces repeated native close requests', async () => {
  let finishSave!: () => void
  save.mockReturnValueOnce(new Promise<void>((resolve) => (finishSave = resolve)))
  await boot()
  document.querySelector<HTMLButtonElement>('[data-theme-choice="dark"]')!.click()
  await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
  const event = { preventDefault: vi.fn() }
  const closing = requestClose!(event)
  await requestClose!(event)
  expect(event.preventDefault).toHaveBeenCalledTimes(2)
  expect(destroy).not.toHaveBeenCalled()
  finishSave()
  await closing
  expect(destroy).toHaveBeenCalledOnce()
})

it('keeps the window after a failed save and closes after an explicit successful retry', async () => {
  save.mockRejectedValueOnce(new Error('disk full'))
  await boot()
  document.querySelector<HTMLButtonElement>('[data-theme-choice="dark"]')!.click()
  await vi.waitFor(() => expect(document.querySelector('[data-retry-save]')).not.toBeNull())
  const event = { preventDefault: vi.fn() }
  await requestClose!(event)
  expect(destroy).not.toHaveBeenCalled()
  document.querySelector<HTMLButtonElement>('[data-retry-save]')!.click()
  await vi.waitFor(() => expect(document.querySelector('[data-retry-save]')).toBeNull())
  await requestClose!(event)
  expect(destroy).toHaveBeenCalledOnce()
})

function chooseLocale(locale: string) {
  const select = document.querySelector<HTMLSelectElement>('[data-language]')!
  select.value = locale
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

it.each([false, true])(
  'waits for cold menu catalogs and ignores stale labels (switch again: %s)',
  async (switchAgain) => {
    let unlock!: () => void
    const waiting = new Promise<void>((resolve) => (unlock = resolve))
    vi.doMock('./repository-copy', async () => {
      const real = await vi.importActual<typeof import('./repository-copy')>('./repository-copy')
      return {
        ...real,
        loadRepositoryCatalog: async (locale: Parameters<typeof real.loadRepositoryCatalog>[0]) => {
          if (locale === 'ja') await waiting
          return real.loadRepositoryCatalog(locale)
        },
      }
    })
    await boot()
    document.querySelector<HTMLButtonElement>('[data-section="general"]')!.click()
    await vi.waitFor(() => expect(document.querySelector('[data-language]')).not.toBeNull())
    await vi.dynamicImportSettled()
    menu.mockClear()
    dock.mockClear()
    try {
      chooseLocale('ja')
      await vi.dynamicImportSettled()
      expect(menu).not.toHaveBeenCalled()
      expect(dock).not.toHaveBeenCalled()
      if (switchAgain) chooseLocale('fr')
    } finally {
      unlock()
    }
    const file = switchAgain ? 'Fichier' : 'ファイル'
    const input = switchAgain ? 'Saisie' : '入力'
    const opened = switchAgain ? 'Ouverts' : '開いている項目'
    await vi.waitFor(() => {
      expect(menu.mock.calls.map(([labels]) => [labels.file, labels.input])).toEqual([
        [file, input],
      ])
      expect(dock.mock.calls.map(([, label]) => label)).toEqual([opened])
    })
  },
)
