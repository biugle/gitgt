import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import config from '../app.config.json'
import { DEFAULT_PREFERENCES } from './lib/settings'

type CloseEvent = { preventDefault(): void }
let requestClose: ((event: CloseEvent) => Promise<void>) | undefined
let dispose: (() => void) | undefined
const save = vi.fn()
const destroy = vi.fn()
const beginCloseListener = vi.fn(async () => {})
const stopCloseListener = vi.fn()
const menu = vi.fn()
const dock = vi.fn()
const claimUpdateOwner = vi.fn()
const releaseUpdateOwner = vi.fn()
const routeUpdateAction = vi.fn()
const publishUpdate = vi.fn()
const updateCheck = vi.fn()
const eventHandlers = new Map<string, (event: { payload: unknown }) => void>()
const eventTargets = new Map<string, string | undefined>()
const beginListen = vi.fn(async (_name: string) => {})
const endListen = vi.fn((name: string, _registration: symbol) => eventHandlers.delete(name))
const shellSubscriptions = () =>
  beginListen.mock.calls.filter(([name]) => name.startsWith('shell-') || name.startsWith('hosted-'))
let updatesReady = false
let automaticDownloadsEnabled = false

beforeEach(() => {
  vi.resetModules()
  requestClose = undefined
  updatesReady = false
  automaticDownloadsEnabled = false
  eventHandlers.clear()
  eventTargets.clear()
  beginCloseListener.mockReset()
  stopCloseListener.mockReset()
  beginListen.mockReset()
  endListen.mockClear()
  save.mockReset().mockResolvedValue(undefined)
  destroy.mockReset().mockResolvedValue(undefined)
  claimUpdateOwner.mockReset().mockResolvedValue({
    isOwner: true,
    owner: 'main',
    status: {
      state: 'idle',
      version: '',
      progress: '',
      date: '',
      notes: '',
    },
  })
  releaseUpdateOwner.mockReset().mockResolvedValue(undefined)
  routeUpdateAction.mockReset().mockResolvedValue('execute')
  publishUpdate.mockReset().mockResolvedValue(undefined)
  updateCheck.mockReset().mockResolvedValue(null)
  location.hash = ''
  document.body.innerHTML = '<div id="app"></div>'
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal('CSS', { escape: (text: string) => text })
  vi.doMock('@tauri-apps/api/event', () => ({
    listen: async (
      name: string,
      handler: (event: { payload: unknown }) => void,
      options?: { target: string },
    ) => {
      if (name.startsWith('shell-update-')) expect(options?.target).toBe('current')
      await beginListen(name)
      eventTargets.set(name, options?.target)
      eventHandlers.set(name, handler)
      const registration = Symbol(name)
      return () => endListen(name, registration)
    },
  }))
  vi.doMock('@tauri-apps/plugin-updater', () => ({ check: updateCheck }))
  vi.doMock('@tauri-apps/api/window', () => ({
    getCurrentWindow: () => ({
      label: 'current',
      setTheme: vi.fn().mockResolvedValue(undefined),
      destroy,
      onCloseRequested: async (handler: typeof requestClose) => {
        await beginCloseListener()
        requestClose = handler
        return stopCloseListener
      },
    }),
  }))
  vi.doMock('./lib/api', () => ({
    native: true,
    nativeCall: async (command: string) => {
      switch (command) {
        case 'shell_update_claim':
          return claimUpdateOwner()
        case 'shell_update_release':
          return releaseUpdateOwner()
        case 'shell_update_route_action':
          return routeUpdateAction()
        case 'shell_update_publish':
          return publishUpdate()
        default:
          throw new Error(`Unexpected native update command: ${command}`)
      }
    },
    api: {
      syncTabs: async () => {},
      info: async () => ({
        name: config.name,
        version: config.version,
        platform: 'macos',
        architecture: 'aarch64',
        debug: false,
        updatesReady,
      }),
      loadPreferences: async () => ({
        ...DEFAULT_PREFERENCES,
        locale: 'zh-CN',
        checkUpdatesOnLaunch: false,
        downloadUpdatesAutomatically: automaticDownloadsEnabled,
      }),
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
  vi.doUnmock('./features/git/manual-diff-entry')
  vi.doUnmock('./features/editor/pick')
  vi.doUnmock('@tauri-apps/api/window')
  vi.doUnmock('@tauri-apps/api/event')
  vi.doUnmock('@tauri-apps/plugin-updater')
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

it('routes file tools on the welcome page, directing disabled editor users to its switch', async () => {
  const showManualDiff = vi.fn()
  const openSelectedFile = vi.fn()
  vi.doMock('./features/git/manual-diff-entry', () => ({ showManualDiff }))
  vi.doMock('./features/editor/pick', () => ({ openSelectedFile }))
  dispose = (await import('./main')).disposeApplication
  await vi.waitFor(() => expect(eventHandlers.has('shell-menu')).toBe(true))
  await vi.waitFor(() => expect(document.querySelector('[data-open-local]')).not.toBeNull())
  const send = eventHandlers.get('shell-menu')!
  send({ payload: 'shell:manual-diff' })
  expect(document.querySelector('[data-manual-compare]')).toBeNull()
  const selector = '[data-switch="builtinTextEditor"]'
  await vi.waitFor(() => expect(document.activeElement?.matches(selector)).toBe(true))
  expect(location.hash).toBe('#/settings/general')
  expect(showManualDiff).not.toHaveBeenCalled()
  expect(document.querySelector('[data-manual-compare]')).toBeNull()
  expect(document.querySelector('.editor-tools [data-tip]')?.getAttribute('data-tip')).toContain(
    '按需加载',
  )
  send({ payload: 'shell:edit-file' })
  expect(openSelectedFile).not.toHaveBeenCalled()
  document.querySelector<HTMLButtonElement>(selector)!.click()
  await vi.waitFor(() => expect(document.querySelector('[data-edit-file]')).not.toBeNull())
  const encoding = '[data-switch="showFileEncoding"]'
  expect(document.querySelector(encoding)?.getAttribute('aria-checked')).toBe('true')
  document.querySelector<HTMLButtonElement>(encoding)!.click()
  await vi.waitFor(() =>
    expect(document.querySelector(encoding)?.getAttribute('aria-checked')).toBe('false'),
  )
  expect(document.querySelector(selector)?.getAttribute('aria-checked')).toBe('true')
  const compare = document.querySelector<HTMLButtonElement>('[data-manual-compare]')!
  expect(compare.textContent).toBe('文本对比')
  compare.click()
  await vi.waitFor(() => expect(showManualDiff).toHaveBeenCalledOnce())
  expect(showManualDiff).toHaveBeenCalledWith('zh-CN', expect.any(AbortSignal))
  send({ payload: 'shell:manual-diff' })
  await vi.waitFor(() => expect(showManualDiff).toHaveBeenCalledTimes(2))
  send({ payload: 'shell:edit-file' })
  await vi.waitFor(() => expect(openSelectedFile).toHaveBeenCalledOnce())
  const [enabled, signal, ticket] = openSelectedFile.mock.calls[0]
  expect(enabled()).toBe(true)
  expect(ticket).toBeUndefined()
  expect(signal).toBe(showManualDiff.mock.calls[0][1])
  dispose()
  expect(signal.aborted).toBe(true)
})

it('routes native menu, Dock and status item commands only to the intended window', async () => {
  dispose = (await import('./main')).disposeApplication
  await vi.waitFor(() => expect(eventHandlers.has('shell-open-ai')).toBe(true))
  for (const name of ['shell-menu', 'shell-open-recent', 'shell-open-ai']) {
    expect(eventTargets.get(name), name).toBe('current')
  }
  for (const name of ['shell-preferences-changed', 'hosted-changed', 'hosted-credential-changed']) {
    expect(eventHandlers.has(name), name).toBe(true)
  }
})

it('restores close protection after a registration error without duplicating other commands', async () => {
  beginCloseListener.mockRejectedValueOnce(new Error('temporarily unavailable'))
  dispose = (await import('./main')).disposeApplication
  const retry = () => document.querySelector<HTMLButtonElement>('[data-retry-events]')
  await vi.waitFor(() => expect(retry()).not.toBeNull())
  await vi.waitFor(() => expect(eventHandlers.has('shell-open-ai')).toBe(true))
  const subscriptions = shellSubscriptions()
  expect(requestClose).toBeUndefined()
  retry()!.click()
  await vi.waitFor(() => expect(requestClose).toBeTypeOf('function'))
  expect(shellSubscriptions()).toEqual(subscriptions)
  expect(retry()).toBeNull()
  const event = { preventDefault: vi.fn() }
  await requestClose!(event)
  expect(event.preventDefault).toHaveBeenCalledOnce()
  expect(destroy).toHaveBeenCalledOnce()
  dispose()
  expect(stopCloseListener).toHaveBeenCalledOnce()
})

it('releases a late native close listener once even if its window disappeared', async () => {
  let resume!: () => void
  beginCloseListener.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        resume = resolve
      }),
  )
  stopCloseListener.mockRejectedValueOnce(new Error('window gone'))
  dispose = (await import('./main')).disposeApplication
  await vi.waitFor(() => expect(beginCloseListener).toHaveBeenCalledOnce())
  dispose()
  resume()
  await vi.waitFor(() => expect(stopCloseListener).toHaveBeenCalledOnce())
  expect(destroy).not.toHaveBeenCalled()
})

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

it('honors editor cancellation on navigation and native close, then permits a retry', async () => {
  await boot()
  const { registerEditor } = await import('./features/editor/guard')
  const cancel = vi.fn().mockResolvedValue(false)
  const release = registerEditor(cancel)
  const event = { preventDefault: vi.fn() }
  try {
    document.querySelector<HTMLButtonElement>('[data-home]')!.click()
    await vi.waitFor(() => expect(cancel).toHaveBeenCalled())
    expect(location.hash).toContain('/settings')
    await requestClose!(event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(destroy).not.toHaveBeenCalled()
  } finally {
    release()
  }
  await requestClose!(event)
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
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
  expect(save.mock.calls[1][0]).toEqual(save.mock.calls[0][0])
  expect(save.mock.calls[1][0]).toMatchObject({ appearance: 'dark' })
  await requestClose!(event)
  expect(destroy).toHaveBeenCalledOnce()
})

it('lets the latest change supersede an unsaved preference without writing the workspace', async () => {
  save.mockRejectedValueOnce(new Error('disk full'))
  await boot()
  for (const mode of ['dark', 'light']) {
    document.querySelector<HTMLButtonElement>(`[data-theme-choice="${mode}"]`)!.click()
    await vi.waitFor(() => expect(save.mock.calls.at(-1)?.[0].appearance).toBe(mode))
  }
  expect(save.mock.calls.at(-1)?.[0]).not.toHaveProperty('workspace')
})
it.each(['shell-preferences-changed', 'shell-update-state'])(
  'stops registration as soon as the window closes during %s',
  async (target) => {
    updatesReady = target.startsWith('shell-update')
    let resume!: () => void
    const waiting = new Promise<void>((resolve) => {
      resume = resolve
    })
    beginListen.mockImplementation(async (name) => {
      if (name === target) await waiting
    })
    dispose = (await import('./main')).disposeApplication
    await vi.waitFor(() => expect(beginListen).toHaveBeenCalledWith(target))
    dispose()
    const count = beginListen.mock.calls.length
    resume()
    await vi.waitFor(() => expect(endListen).toHaveBeenCalledWith(target, expect.anything()))
    expect(beginListen).toHaveBeenCalledTimes(count)
    expect(eventHandlers.size).toBe(0)
    expect(claimUpdateOwner).not.toHaveBeenCalled()
  },
)

it.each(['hosted-credential-changed', 'shell-open-recent', 'shell-menu'])(
  'preserves independent window commands if %s fails to register',
  async (target) => {
    beginListen.mockImplementation(async (name) => {
      if (name === target) throw new Error('registration unavailable')
    })
    dispose = (await import('./main')).disposeApplication
    await vi.waitFor(() => expect(eventHandlers.has('shell-open-ai')).toBe(true))
    expect(eventHandlers.has('shell-preferences-changed')).toBe(true)
    if (target !== 'shell-menu') expect(eventHandlers.has('shell-menu')).toBe(true)
    expect(eventHandlers.has(target)).toBe(false)
    const retry = () => document.querySelector<HTMLButtonElement>('[data-retry-events]')
    await vi.waitFor(() => expect(retry()).not.toBeNull())
    beginListen.mockReset()
    retry()!.click()
    await vi.waitFor(() => expect(eventHandlers.has(target)).toBe(true))
    expect(shellSubscriptions()).toEqual([[target]])
    expect(retry()).toBeNull()
    dispose()
    expect(eventHandlers.size).toBe(0)
  },
)

it('unsubscribes once when the window closes during the updater ownership claim', async () => {
  updatesReady = true
  let finish!: () => void
  claimUpdateOwner.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ isOwner: true, status: { state: 'idle' } })
      }),
  )
  dispose = (await import('./main')).disposeApplication
  await vi.waitFor(() => expect(claimUpdateOwner).toHaveBeenCalledOnce())
  dispose()
  finish()
  await vi.waitFor(() => expect(releaseUpdateOwner).toHaveBeenCalledOnce())
  expect(eventHandlers.size).toBe(0)
  const stops = endListen.mock.calls.map(([, registration]) => registration)
  expect(endListen).toHaveBeenCalledWith('shell-update-state', expect.anything())
  expect(stops.length).toBe(new Set(stops).size)
})

it('releases updater ownership when a webview reloads or leaves the page', async () => {
  updatesReady = true
  const application = await import('./main')
  dispose = application.disposeApplication
  await vi.waitFor(() => expect(claimUpdateOwner).toHaveBeenCalledOnce())

  window.dispatchEvent(new Event('pagehide'))

  await vi.waitFor(() => expect(releaseUpdateOwner).toHaveBeenCalledOnce())
})

it('starts an offered update download when another window enables automatic downloads', async () => {
  updatesReady = true
  location.hash = '#/settings/about'
  const update = {
    rid: 1,
    version: '0.1.17',
    body: 'Update notes',
    close: vi.fn().mockResolvedValue(undefined),
    download: vi.fn().mockResolvedValue(undefined),
    install: vi.fn().mockResolvedValue(undefined),
  }
  updateCheck.mockResolvedValue(update)
  dispose = (await import('./main')).disposeApplication

  await vi.waitFor(() => expect(updateCheck).toHaveBeenCalledOnce())
  await vi.waitFor(() =>
    expect(document.querySelector('[data-update]')?.textContent).toContain('下载更新'),
  )
  await vi.waitFor(() => expect(eventHandlers.has('shell-preferences-changed')).toBe(true))
  eventHandlers.get('shell-preferences-changed')!({
    payload: { downloadUpdatesAutomatically: true },
  })

  await vi.waitFor(() => expect(update.download).toHaveBeenCalledOnce())
  expect(update.install).not.toHaveBeenCalled()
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

it('shows owner progress on a peer without downloading again and unregisters on disposal', async () => {
  updatesReady = true
  routeUpdateAction.mockResolvedValue('forwarded')
  claimUpdateOwner.mockResolvedValue({
    isOwner: false,
    owner: 'main',
    status: { state: 'idle', version: '', date: '', progress: '', notes: '' },
  })
  await boot()
  await vi.waitFor(() => expect(claimUpdateOwner).toHaveBeenCalledOnce())
  eventHandlers.get('shell-update-state')?.({
    payload: { state: 'downloading', version: '1', progress: '47%', date: '' },
  })
  expect(document.querySelector('.statusbar [data-install-update]')?.textContent).toContain('47%')
  expect(updateCheck).not.toHaveBeenCalled()
  dispose?.()
  dispose = undefined
  await vi.waitFor(() => expect(releaseUpdateOwner).toHaveBeenCalledOnce())
})
