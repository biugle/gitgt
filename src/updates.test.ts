import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import config from '../app.config.json'
import { DEFAULT_PREFERENCES } from './lib/settings'
import { translate, loadShellCatalog } from './i18n'
import { bilingualReleaseBody } from './shared/release-notes.mjs'

let dispose: (() => void) | undefined
const check = vi.fn()
const save = vi.fn()
const restart = vi.fn()
const closeResource = vi.fn()
let automaticDownload = false
let checkOnLaunch = false
let lastUpdateCheckAt = Date.now()
let updatesReady = true
let nextUpdateResourceId = 1
type Progress =
  | { event: 'Finished' }
  | { event: 'Started'; data: { contentLength: number } }
  | { event: 'Progress'; data: { chunkLength: number } }

beforeEach(async () => {
  await loadShellCatalog('zh-CN')
  vi.resetModules()
  check.mockReset()
  save.mockReset().mockResolvedValue(undefined)
  restart.mockReset().mockResolvedValue(undefined)
  closeResource.mockReset().mockResolvedValue(undefined)
  nextUpdateResourceId = 1
  automaticDownload = false
  checkOnLaunch = false
  lastUpdateCheckAt = Date.now()
  updatesReady = true
  localStorage.clear()
  location.hash = ''
  document.body.innerHTML = '<div id="app"></div>'
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-CN'])
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal('CSS', { escape: (text: string) => text })
  vi.doMock('@tauri-apps/plugin-updater', () => ({ check }))
  vi.doMock('@tauri-apps/api/core', () => ({
    Resource: class {
      constructor(readonly rid: number) {}
      close() {
        return closeResource(this.rid)
      }
    },
  }))
  vi.doMock('./lib/api', () => ({
    native: false,
    nativeCall: vi.fn().mockResolvedValue(undefined),
    api: {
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
        checkUpdatesOnLaunch: checkOnLaunch,
        downloadUpdatesAutomatically: automaticDownload,
        lastUpdateCheckAt,
      }),
      savePreferences: save,
      patchPreferences: save,
      flushPreferences: async () => {},
      restart,
    },
  }))
})
afterEach(() => {
  dispose?.()
  dispose = undefined
  vi.doUnmock('./lib/api')
  vi.doUnmock('@tauri-apps/plugin-updater')
  vi.doUnmock('@tauri-apps/api/core')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function launch() {
  dispose = (await import('./main')).disposeApplication
  await vi.waitFor(() => expect(document.querySelector('h1')?.textContent).toContain(config.name))
}
async function boot() {
  await launch()
  document.querySelector<HTMLButtonElement>('[data-shell-settings]')!.click()
  await vi.waitFor(() =>
    expect(document.querySelector('[data-section="appearance"]')).not.toBeNull(),
  )
}
function about() {
  document.querySelector<HTMLButtonElement>('[data-section="about"]')!.click()
}
function clickUpdate() {
  document.querySelector<HTMLButtonElement>('[data-update]')!.click()
}
async function available() {
  await vi.waitFor(() =>
    expect(document.querySelector('[data-update]')?.textContent).toContain('下载更新'),
  )
}
function nextUpdate(body = 'Latest release notes') {
  const [major, minor] = config.version.split('.')
  return {
    rid: nextUpdateResourceId++,
    version: `${major}.${Number(minor) + 1}.0`,
    body,
    close: vi.fn().mockResolvedValue(undefined),
    install: vi.fn().mockResolvedValue(undefined),
    download: vi.fn(async (progress: (event: Progress) => void) => {
      progress({ event: 'Started', data: { contentLength: 1024 } })
      progress({ event: 'Progress', data: { chunkLength: 1024 } })
    }),
  }
}

it('switches available update notes by interface language without checking or downloading again', async () => {
  automaticDownload = false
  const update = {
    ...nextUpdate('English update notes'),
    rawJson: {
      notesByLanguage: { en: 'English update notes', zh: '中文更新日志' },
    },
  }
  check.mockResolvedValue(update)
  await boot()
  about()
  await available()
  expect(document.querySelector('.release-notes')?.textContent).toContain('中文更新日志')
  for (const locale of ['zh-TW', 'en', 'fr']) {
    document.querySelector<HTMLButtonElement>('[data-section="general"]')!.click()
    const field = document.querySelector<HTMLSelectElement>('[data-language]')!
    field.value = locale
    field.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() => expect(document.documentElement.lang).toBe(locale))
    about()
    await vi.waitFor(() =>
      expect(document.querySelector('.release-notes')?.textContent).toContain(
        locale === 'zh-TW' ? '中文更新日志' : 'English update notes',
      ),
    )
  }
  expect(check).toHaveBeenCalledOnce()
  expect(update.download).not.toHaveBeenCalled()
})

it('downloads the update from the settings prompt after its automatic check', async () => {
  const update = nextUpdate()
  automaticDownload = false
  check.mockResolvedValue(update)
  await boot()
  about()
  await available()
  clickUpdate()
  await vi.waitFor(() => expect(update.download).toHaveBeenCalledOnce())
  await vi.waitFor(() =>
    expect(
      document.querySelector('.about-update-controls [data-install-update]')?.textContent,
    ).toBe('安装更新'),
  )
  expect(update.install).not.toHaveBeenCalled()
})

it('checks on launch and downloads automatically while leaving installation manual', async () => {
  const update = nextUpdate()
  check.mockResolvedValue(update)
  checkOnLaunch = true
  lastUpdateCheckAt = Date.now()
  automaticDownload = true
  await launch()
  await vi.waitFor(() => expect(check).toHaveBeenCalledOnce())
  await vi.waitFor(() => expect(update.download).toHaveBeenCalledOnce())
  expect(update.install).not.toHaveBeenCalled()
})

it('keeps the active repository view mounted while the launch check completes', async () => {
  let finishCheck!: (value: ReturnType<typeof nextUpdate>) => void
  check.mockImplementation(() => new Promise((resolve) => (finishCheck = resolve)))
  checkOnLaunch = true
  let renders = 0
  const onRendered = () => renders++
  window.addEventListener('gitgt:rendered', onRendered)
  try {
    await launch()
    await vi.waitFor(() => expect(finishCheck).toBeTypeOf('function'))
    location.hash = '#/repository'
    await vi.waitFor(() => expect(document.querySelector('#git-host')).not.toBeNull())
    const gitHost = document.querySelector('#git-host')
    const rendersBeforeCheckCompletes = renders
    finishCheck(nextUpdate())
    await vi.waitFor(() => expect(document.querySelector('.update-dot')).not.toBeNull())
    expect(check).toHaveBeenCalledOnce()
    expect(document.querySelector('#git-host')).toBe(gitHost)
    expect(renders).toBe(rendersBeforeCheckCompletes)
  } finally {
    window.removeEventListener('gitgt:rendered', onRendered)
  }
})

it('checks automatically when Settings opens without replacing its form', async () => {
  check.mockResolvedValue(nextUpdate())
  await launch()
  expect(check).not.toHaveBeenCalled()
  document.querySelector<HTMLButtonElement>('[data-shell-settings]')!.click()
  const language = document.querySelector('[data-language]')
  await vi.waitFor(() => expect(check).toHaveBeenCalledOnce())
  await vi.waitFor(() => expect(document.querySelector('.update-dot')).not.toBeNull())
  expect(document.querySelector('[data-language]')).toBe(language)
})

it('starts downloading an already offered update after automatic downloads are enabled', async () => {
  const update = nextUpdate()
  check.mockResolvedValue(update)
  await boot()
  about()
  await available()
  document.querySelector<HTMLButtonElement>('[data-switch="downloadUpdatesAutomatically"]')!.click()
  await vi.waitFor(() => expect(update.download).toHaveBeenCalledOnce())
  expect(update.install).not.toHaveBeenCalled()
})

it('retries a failed automatic download when Settings is opened again', async () => {
  const first = nextUpdate()
  const retry = nextUpdate()
  first.download.mockRejectedValueOnce(new Error('network unavailable'))
  check.mockResolvedValueOnce(first).mockResolvedValueOnce(retry)
  automaticDownload = true
  await boot()
  await vi.waitFor(() => expect(first.download).toHaveBeenCalledOnce())
  await vi.waitFor(() => expect(first.close).toHaveBeenCalledOnce())

  document.querySelector<HTMLButtonElement>('[data-home]')!.click()
  await vi.waitFor(() => expect(document.querySelector('[data-section="about"]')).toBeNull())
  document.querySelector<HTMLButtonElement>('[data-shell-settings]')!.click()
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2))
  await vi.waitFor(() => expect(retry.download).toHaveBeenCalledOnce())
  expect(retry.install).not.toHaveBeenCalled()
})

it('does not query an updater that is unavailable for this runtime', async () => {
  updatesReady = false
  checkOnLaunch = true
  check.mockResolvedValue(null)
  await boot()
  expect(check).not.toHaveBeenCalled()
})

it('automatically checks on settings entry and safely shows notes without installing', async () => {
  const update = { ...nextUpdate('<img src="x" onerror="run()">'), date: '2026-12-03T05:04:05Z' }
  check.mockResolvedValue(update)
  await boot()
  await vi.waitFor(() => expect(check).toHaveBeenCalledOnce())
  about()
  await available()
  expect(check).toHaveBeenCalledWith({ timeout: 15_000 })
  expect(document.querySelector('.release-notes')?.textContent).toContain(update.body)
  expect(document.querySelector('.release-notes img')).toBeNull()
  const notesCard = document.querySelector('.release-notes')!.closest('.settings-card')!
  expect(notesCard.querySelector('[data-update]')).toBeNull()
  expect(notesCard.querySelector('.release-notes-meta')?.textContent).toContain(update.version)
  expect(notesCard.querySelector('time')?.getAttribute('datetime')).toBe(update.date)
  expect(notesCard.previousElementSibling?.querySelector('[data-update]')).not.toBeNull()
  expect(update.download).not.toHaveBeenCalled()
  expect(restart).not.toHaveBeenCalled()
})

it('retains Chinese notes with a body-only updater response', async () => {
  check.mockResolvedValue(nextUpdate(bilingualReleaseBody({ en: 'English body', zh: '中文正文' })))
  await boot()
  about()
  await available()
  expect(document.querySelector('.release-notes')?.textContent).toContain('中文正文')
  expect(document.querySelector('.release-notes')?.textContent).not.toContain('English body')
})

it('allows a manual check during the automatic cooldown', async () => {
  check.mockResolvedValue(null)
  await boot()
  about()
  await vi.waitFor(() =>
    expect(document.querySelector('main')?.textContent).toContain('已是最新版本'),
  )
  document.querySelector<HTMLButtonElement>('[data-home]')!.click()
  await vi.waitFor(() => expect(document.querySelector('[data-section="about"]')).toBeNull())
  document.querySelector<HTMLButtonElement>('[data-shell-settings]')!.click()
  about()
  await vi.waitFor(() =>
    expect(document.querySelector('main')?.textContent).toContain('已是最新版本'),
  )
  expect(check).toHaveBeenCalledOnce()
  clickUpdate()
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2))
})

it.each(['中文', String.fromCharCode(1)])(
  'bounds encoded release notes for all windows with %j',
  async (text) => {
    const body = text.repeat(40000)
    check.mockResolvedValue({
      ...nextUpdate(body),
      rawJson: { notesByLanguage: { en: body, zh: body } },
    })
    const { ShellUpdates } = await import('./shell-updates')
    const changed = vi.fn()
    const controller = new ShellUpdates({
      ready: () => true,
      changed,
      prepareInstall: async () => undefined,
      failInstall: async () => {},
    })
    try {
      await controller.check()
      const notes = changed.mock.calls.at(-1)![4]
      expect(new TextEncoder().encode(notes).length).toBeLessThanOrEqual(131072)
      expect(JSON.parse(notes).notesByLanguage.zh).toContain(text)
    } finally {
      controller.dispose()
    }
  },
)

it('keeps checks short, gives downloads their own deadline and coalesces rapid progress', async () => {
  const update = nextUpdate()
  update.download.mockImplementation(async (progress) => {
    progress({ event: 'Started', data: { contentLength: 1000 } })
    for (let i = 0; i < 1000; i++) progress({ event: 'Progress', data: { chunkLength: 1 } })
  })
  check.mockResolvedValue(update)
  const { ShellUpdates } = await import('./shell-updates')
  const changed = vi.fn()
  const controller = new ShellUpdates({
    ready: () => true,
    changed,
    prepareInstall: async () => undefined,
    failInstall: async () => {},
  })
  try {
    await controller.check()
    changed.mockClear()
    await controller.download()
    expect(check).toHaveBeenCalledWith({ timeout: 15000 })
    expect(update.download).toHaveBeenCalledWith(expect.any(Function), { timeout: 300000 })
    expect(changed.mock.calls.length).toBeLessThan(10)
    expect(changed).toHaveBeenLastCalledWith(
      'downloaded',
      update.version,
      '100%',
      '',
      JSON.stringify({ notes: update.body }),
    )
    changed.mockClear()
    const late = update.download.mock.calls[0][0]
    late({ event: 'Started', data: { contentLength: 2000 } })
    late({ event: 'Finished' })
    expect(changed).not.toHaveBeenCalled()
  } finally {
    controller.dispose()
  }
})

it('keeps a downloaded package available when install preparation is blocked, then retries it', async () => {
  const update = nextUpdate()
  check.mockResolvedValue(update)
  const changed = vi.fn()
  const failInstall = vi.fn().mockResolvedValue(undefined)
  const installPreparationFailed = vi.fn()
  const prepareInstall = vi
    .fn<() => Promise<string | undefined>>()
    .mockRejectedValueOnce(new Error('another window has an open dialog'))
    .mockResolvedValue(undefined)
  const { ShellUpdates } = await import('./shell-updates')
  const controller = new ShellUpdates({
    ready: () => true,
    changed,
    prepareInstall,
    failInstall,
    installPreparationFailed,
  })
  try {
    await controller.check()
    await controller.download()
    await controller.install()

    expect(update.install).not.toHaveBeenCalled()
    expect(update.close).not.toHaveBeenCalled()
    expect(installPreparationFailed).toHaveBeenCalledOnce()
    expect(failInstall).not.toHaveBeenCalled()
    expect(changed).toHaveBeenLastCalledWith(
      'downloaded',
      update.version,
      '100%',
      '',
      JSON.stringify({ notes: update.body }),
    )

    await controller.install()

    expect(prepareInstall).toHaveBeenCalledTimes(2)
    expect(update.install).toHaveBeenCalledOnce()
    expect(restart).toHaveBeenCalledOnce()
    expect(closeResource).toHaveBeenCalledWith(update.rid)
  } finally {
    controller.dispose()
  }
})

it('releases downloaded bytes and the update resource when its window is disposed', async () => {
  const update = nextUpdate()
  check.mockResolvedValue(update)
  const { ShellUpdates } = await import('./shell-updates')
  const controller = new ShellUpdates({
    ready: () => true,
    changed: vi.fn(),
    prepareInstall: async () => undefined,
    failInstall: vi.fn().mockResolvedValue(undefined),
  })
  await controller.check()
  await controller.download()

  controller.dispose()

  expect(update.close).toHaveBeenCalledOnce()
  expect(update.install).not.toHaveBeenCalled()
  expect(restart).not.toHaveBeenCalled()
})

it('closes download resources created after the owning window is disposed', async () => {
  const update = nextUpdate()
  let finishDownload!: () => void
  update.download.mockImplementation(
    () => new Promise<void>((resolve) => (finishDownload = resolve)),
  )
  check.mockResolvedValue(update)
  const { ShellUpdates } = await import('./shell-updates')
  const controller = new ShellUpdates({
    ready: () => true,
    changed: vi.fn(),
    prepareInstall: async () => undefined,
    failInstall: vi.fn().mockResolvedValue(undefined),
  })
  await controller.check()
  const download = controller.download()
  await vi.waitFor(() => expect(finishDownload).toBeTypeOf('function'))

  controller.dispose()
  expect(update.close).toHaveBeenCalledOnce()

  finishDownload()
  await download

  expect(update.close).toHaveBeenCalledTimes(2)
  expect(update.install).not.toHaveBeenCalled()
  expect(restart).not.toHaveBeenCalled()
})

it('releases the install barrier without starting the installer if its owner is disposed during preparation', async () => {
  const update = nextUpdate()
  let finishPreparation!: (requestId: string) => void
  const prepareInstall = vi.fn(
    () => new Promise<string>((resolve) => (finishPreparation = resolve)),
  )
  const failInstall = vi.fn().mockResolvedValue(undefined)
  check.mockResolvedValue(update)
  const { ShellUpdates } = await import('./shell-updates')
  const controller = new ShellUpdates({
    ready: () => true,
    changed: vi.fn(),
    prepareInstall,
    failInstall,
  })
  await controller.check()
  await controller.download()
  const installing = controller.install()
  await vi.waitFor(() => expect(finishPreparation).toBeTypeOf('function'))

  controller.dispose()
  finishPreparation('install-request')
  await installing

  expect(update.install).not.toHaveBeenCalled()
  expect(failInstall).toHaveBeenCalledWith('install-request')
})

it('releases both updater resources after an installer error and allows a fresh check', async () => {
  const update = nextUpdate()
  update.install.mockRejectedValueOnce(new Error('installer failed'))
  check.mockResolvedValueOnce(update).mockResolvedValueOnce(null)
  const failInstall = vi.fn().mockResolvedValue(undefined)
  const { ShellUpdates } = await import('./shell-updates')
  const controller = new ShellUpdates({
    ready: () => true,
    changed: vi.fn(),
    prepareInstall: async () => 'install-request',
    failInstall,
  })
  try {
    await controller.check()
    await controller.download()
    await controller.install()

    expect(update.install).toHaveBeenCalledOnce()
    expect(update.close).toHaveBeenCalledOnce()
    expect(failInstall).toHaveBeenCalledWith('install-request')
    expect(restart).not.toHaveBeenCalled()
    await controller.check()
    expect(check).toHaveBeenCalledTimes(2)
  } finally {
    controller.dispose()
  }
})

it('does not restart after updater failure and releases the old update before retrying a current feed', async () => {
  const update = nextUpdate()
  update.download.mockRejectedValueOnce(new Error('verification failed'))
  check.mockResolvedValueOnce(update).mockResolvedValueOnce(null)
  automaticDownload = true
  await boot()
  about()
  await vi.waitFor(() => expect(update.download).toHaveBeenCalledOnce())
  await vi.waitFor(() =>
    expect(document.querySelector('main')?.textContent).toContain(translate('zh-CN', '更新失败')),
  )
  expect(restart).not.toHaveBeenCalled()
  clickUpdate()
  await vi.waitFor(() =>
    expect(document.querySelector('main')?.textContent).toContain('已是最新版本'),
  )
  expect(update.close).toHaveBeenCalledOnce()
  expect(document.querySelector('.release-notes:not([data-release-history])')).toBeNull()
})

it('keeps footer progress visible across navigation and exposes matching install actions after download', async () => {
  const update = nextUpdate()
  let progress!: (event: Progress) => void, finishDownload!: () => void
  update.download.mockImplementation(
    (callback) =>
      new Promise<void>((resolve) => {
        progress = callback
        finishDownload = resolve
      }),
  )
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  check.mockResolvedValue(update)
  await boot()
  about()
  clickUpdate()
  await available()
  clickUpdate()
  await vi.waitFor(() => expect(progress).toBeTypeOf('function'))
  progress({ event: 'Started', data: { contentLength: 1000 } })
  clock.mockReturnValue(200)
  progress({ event: 'Progress', data: { chunkLength: 500 } })
  const footer = () =>
    document.querySelector<HTMLButtonElement>('.statusbar-left [data-install-update]')!
  expect(footer().hidden).toBe(false)
  expect(footer().disabled).toBe(true)
  expect(footer().textContent).toContain('50%')
  expect(document.querySelector<HTMLButtonElement>('[data-update]')?.disabled).toBe(true)
  document.querySelector<HTMLButtonElement>('[data-section="general"]')!.click()
  expect(footer().hidden).toBe(false)
  expect(footer().textContent).toContain('50%')
  about()
  expect(document.querySelector('[data-update]')?.textContent).toContain('50%')
  expect(update.download).toHaveBeenCalledOnce()
  expect(update.install).not.toHaveBeenCalled()
  progress({ event: 'Progress', data: { chunkLength: 500 } })
  finishDownload()
  await vi.waitFor(() => expect(footer().textContent).toBe('安装更新'))
  const installButtons = document.querySelectorAll<HTMLButtonElement>('[data-install-update]')
  expect(installButtons).toHaveLength(2)
  for (const button of installButtons) {
    expect(button.className).toBe('button primary')
    expect(button.hidden || button.disabled).toBe(false)
    expect(button.textContent).toBe('安装更新')
  }
  expect(restart).not.toHaveBeenCalled()
})

it.each(['.statusbar-left', '.about-update-controls'])(
  'waits for pending saves before installation from %s',
  async (surface) => {
    const update = nextUpdate()
    check.mockResolvedValue(update)
    let finishSave!: () => void
    save.mockReturnValueOnce(new Promise<void>((resolve) => (finishSave = resolve)))
    await boot()
    document.querySelector<HTMLButtonElement>('[data-theme-choice="dark"]')!.click()
    about()
    await available()
    clickUpdate()
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('[data-install-update]')?.hidden).toBe(
        false,
      ),
    )
    expect(document.querySelector('.statusbar-left [data-install-update]')).not.toBeNull()
    expect(document.querySelector('.statusbar-right [data-install-update]')).toBeNull()
    expect(update.download).toHaveBeenCalledOnce()
    expect(document.querySelector('[data-update]')).toBeNull()
    expect(update.install).not.toHaveBeenCalled()
    expect(restart).not.toHaveBeenCalled()
    document.querySelector<HTMLButtonElement>(`${surface} [data-install-update]`)!.click()
    expect(update.install).not.toHaveBeenCalled()
    finishSave()
    await vi.waitFor(() => expect(restart).toHaveBeenCalledOnce())
    expect(update.install).toHaveBeenCalledOnce()
    expect(closeResource).toHaveBeenCalledWith(update.rid)
    expect(update.close).not.toHaveBeenCalled()
  },
)

it('releases the installed updater before a restart retry checks the feed again', async () => {
  const update = nextUpdate()
  check.mockResolvedValueOnce(update).mockResolvedValueOnce(null)
  restart.mockRejectedValueOnce(new Error('restart unavailable'))
  await boot()
  about()
  await available()
  clickUpdate()
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLButtonElement>('[data-install-update]')?.hidden).toBe(false),
  )
  document.querySelector<HTMLButtonElement>('[data-install-update]')!.click()
  await vi.waitFor(() =>
    expect(document.querySelector('main')?.textContent).toContain(translate('zh-CN', '更新失败')),
  )
  expect(update.install).toHaveBeenCalledOnce()
  expect(closeResource).toHaveBeenCalledWith(update.rid)
  expect(update.close).not.toHaveBeenCalled()
  clickUpdate()
  await vi.waitFor(() =>
    expect(document.querySelector('main')?.textContent).toContain('已是最新版本'),
  )
  expect(check).toHaveBeenCalledTimes(2)
  expect(update.close).not.toHaveBeenCalled()
})

it('blocks installation and restart when pending settings could not be saved', async () => {
  const update = nextUpdate()
  check.mockResolvedValue(update)
  save.mockRejectedValueOnce(new Error('disk full'))
  await boot()
  document.querySelector<HTMLButtonElement>('[data-theme-choice="dark"]')!.click()
  await vi.waitFor(() =>
    expect(document.querySelector('[data-retry-save]')?.getAttribute('title')).toContain(
      translate('zh-CN', '保存失败'),
    ),
  )
  about()
  await available()
  clickUpdate()
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLButtonElement>('[data-install-update]')?.hidden).toBe(false),
  )
  const firstInstallButton = document.querySelector<HTMLButtonElement>(
    '.about-update-controls [data-install-update]',
  )!
  firstInstallButton.click()
  await vi.waitFor(() => {
    const installButton = document.querySelector('.about-update-controls [data-install-update]')
    expect(installButton).not.toBeNull()
    expect(installButton).not.toBe(firstInstallButton)
  })
  expect(update.install).not.toHaveBeenCalled()
  expect(restart).not.toHaveBeenCalled()
  expect(update.close).not.toHaveBeenCalled()

  document.querySelector<HTMLButtonElement>('[data-retry-save]')!.click()
  await vi.waitFor(() => expect(document.querySelector('[data-retry-save]')).toBeNull())
  document.querySelector<HTMLButtonElement>('.about-update-controls [data-install-update]')!.click()
  await vi.waitFor(() => expect(restart).toHaveBeenCalledOnce())
  expect(update.install).toHaveBeenCalledOnce()
})
