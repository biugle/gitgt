import './styles.css'
import './workspace-shell.css'
import { productIdentifier, productName, productVersion } from './lib/product'
import { api, native, type AppInfo } from './lib/api'
import {
  DEFAULT_PREFERENCES,
  escapeHtml,
  normalizePreferences,
  type Preferences,
} from './lib/settings'
import { icon, type Icon } from './lib/icons'
import { translate, loadShellCatalog, type Key } from './i18n'
import { routeFromHash, type Page } from './lib/navigation'
import { applyTypography, applyPalette, loadAppearance } from './lib/appearance'
import { WorkspaceShell } from './workspace-shell'
import { repositoryText, loadRepositoryCatalog } from './repository-copy'
import { presentDialog } from './shared/dialog'
import { enhanceSelects } from './shared/lazy-select'

import type { UpdateState } from './shell-updates'
const root = document.querySelector<HTMLDivElement>('#app')!
const lifecycle = new AbortController()
const loadTooltips = (event: Event) => {
  document.removeEventListener('pointerover', loadTooltips)
  document.removeEventListener('focusin', loadTooltips)
  void import('./shared/tooltip').then(({ installTooltips }) => {
    if (!lifecycle.signal.aborted) installTooltips(lifecycle.signal, event)
  })
}
document.addEventListener('pointerover', loadTooltips, { signal: lifecycle.signal })
document.addEventListener('focusin', loadTooltips, { signal: lifecycle.signal })
let titleClick: ReturnType<typeof setTimeout> | undefined
let versionClick: ReturnType<typeof setTimeout> | undefined
let heartTimer: ReturnType<typeof setTimeout> | undefined
let renderedSettingsSection: string | null = null
let unlistenClose: (() => void) | undefined
let unlistenMenu: (() => void) | undefined
let unlistenPreferences: (() => void) | undefined
let menuContext = ''
let gitMenuLabels: Record<string, string> = {}
let gitMenuEnabled: Record<string, boolean> = {}
let renderingDeferred = false
let sharedPreferenceEpoch = 0
let dismissDialog: (() => void) | undefined
let disposeSelects: (() => void) | undefined
let settingsRenderer: typeof import('./views/settings').renderSettings | undefined
let settingsLoading: Promise<void> | undefined
let preferences = { ...DEFAULT_PREFERENCES }
let info: AppInfo = {
  name: productName,
  version: productVersion,
  platform: 'web',
  architecture: '',
  debug: true,
  updatesReady: false,
}
let page: Page = routeFromHash(location.hash).page === 'settings' ? 'settings' : 'welcome'
let settingsPage = routeFromHash(location.hash).section
let saveState: 'ready' | 'saving' | 'saved' | 'error' = 'ready'
let pendingSave: Promise<void> = Promise.resolve()
let loadFailed = false
let closing = false
let saveRequest = 0
let updateState: UpdateState = 'idle'
let updateVersion = '',
  updateProgress = ''
let updater: import('./shell-updates').ShellUpdates | undefined
let updaterLoading: Promise<import('./shell-updates').ShellUpdates> | undefined
let configurationRenderer: typeof import('./configuration-dialog').configurationDialog | undefined
let configurationUrl = ''
let transferBusy = false
let transferMessage: Key | null = null
let importedGitPreferences: Record<string, string> | undefined
let importedPreferences: Preferences | null = null
let resetRequested = false
let dialogOrigin = '[data-import-file]'
let browserFullscreenDenied = false
let menuLocale: Preferences['locale'] | undefined
let pendingMenu: Promise<void> = Promise.resolve()
let menuFailed = false
const PAGE_LABELS: Record<Page, Key> = { welcome: '欢迎', repository: '项目仓库', settings: '设置' }
const WINDOW_LABELS = {
  minimize: '最小化',
  maximize: '最大化',
  fullscreen: '全屏',
  close: '关闭',
} as const
const colorScheme = matchMedia('(prefers-color-scheme: dark)')
const t = (key: Key, params?: Record<string, string>) => translate(preferences.locale, key, params)
const h = escapeHtml
const windowQuery = new URLSearchParams(location.search)
const secondaryWindow =
  windowQuery.has('repository') || windowQuery.has('group') || windowQuery.has('blank')
const repositoryShell = new WorkspaceShell({
  locale: () => preferences.locale,
  info: () => info,
  render,
  save: async (state, before) => {
    if (native) {
      try {
        const shared = await api.mergeWorkspace(before, state)
        repositoryShell.receiveWorkspace(shared)
        preferences = { ...preferences, workspace: shared }
        render()
        return true
      } catch (error) {
        repositoryShell.error(error)
        return false
      }
    }
    return patch({ workspace: state })
  },
  navigate,
})

async function receiveSharedPreferences(value: Record<string, unknown>) {
  if ('theme' in value && !('appearance' in value)) value = { ...value, appearance: value.theme }
  const keys = [
    'theme',
    'appearance',
    'themeLight',
    'themeDark',
    'uiFontSize',
    'uiFontWeight',
    'uiFontItalic',
    'ligatures',
    'locale',
    'dateFormat',
    'reduceMotion',
    'fontFamily',
    'customFont',
    'fontSize',
    'fontWeight',
    'fontItalic',
    'density',
    'checkUpdatesOnLaunch',
  ] as const
  const workspaceChanged =
    'workspace' in value &&
    JSON.stringify(value.workspace) !== JSON.stringify(repositoryShell.state)
  if (workspaceChanged) repositoryShell.receiveWorkspace(value.workspace)
  const next = normalizePreferences({ ...preferences, ...value, workspace: repositoryShell.state })
  const appearanceChanged = keys.some((key) => preferences[key] !== next[key])
  preferences = next
  window.dispatchEvent(new CustomEvent('gitgt:preferences', { detail: next }))
  if (!appearanceChanged) {
    if (workspaceChanged) render()
    return
  }
  const epoch = ++sharedPreferenceEpoch
  await Promise.all([
    loadShellCatalog(next.locale),
    loadRepositoryCatalog(next.locale),
    loadAppearance(next),
  ])
  if (epoch !== sharedPreferenceEpoch || lifecycle.signal.aborted) return
  applyAppearance()
  render()
}

function applyAppearance() {
  syncNativeMenu()
  applyTypography(preferences)
  const dark = applyPalette(preferences, colorScheme.matches)
  document.documentElement.dataset.reduceMotion = String(preferences.reduceMotion)
  document.documentElement.dataset.dateFormat = preferences.dateFormat
  document.documentElement.lang = preferences.locale
  if (native)
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) =>
      getCurrentWindow().setTheme(
        preferences.appearance === 'system' ? null : dark ? 'dark' : 'light',
      ),
    )
  try {
    localStorage.setItem(`${productIdentifier}.theme`, preferences.theme)
  } catch {
    /* Native preferences remain authoritative. */
  }
}

function syncNativeMenu(force = false) {
  const context = `${preferences.locale}:${page === 'repository' ? repositoryShell.activeRoot : ''}`
  if (!native || (!force && menuContext === context)) return
  menuContext = context
  const locale = preferences.locale
  menuLocale = locale
  pendingMenu = pendingMenu.then(async () => {
    if (lifecycle.signal.aborted || locale !== menuLocale) return
    try {
      await api.syncNativeMenu(
        { ...gitMenuLabels, ...(await import('./native-menu-labels')).nativeMenuLabels(locale) },
        page === 'repository' && Boolean(repositoryShell.activeRoot),
        gitMenuEnabled,
      )
      menuFailed = false
    } catch {
      menuFailed = true
    }
    renderStatus()
  })
}

let renderedRepository: string | null = null
function navigate(next: Page) {
  const sameRepository =
    page === 'repository' && next === page && renderedRepository === repositoryShell.activeRoot
  page = next
  location.hash = `/${next}${next === 'settings' ? '/' + settingsPage : ''}`
  if (!sameRepository) render()
  document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
}

async function patch(value: Partial<Preferences>, replace = false): Promise<boolean> {
  if ('theme' in value && !('appearance' in value)) value = { ...value, appearance: value.theme }
  if (loadFailed && !replace) return false
  if (replace) loadFailed = false
  preferences = normalizePreferences(replace ? value : { ...preferences, ...value })
  if (replace && 'workspace' in value) repositoryShell.initialize(value.workspace)
  const snapshot = { ...preferences }
  const request = ++saveRequest
  applyAppearance()
  saveState = 'saving'
  render()
  void Promise.all([
    loadShellCatalog(preferences.locale),
    loadRepositoryCatalog(preferences.locale),
    loadAppearance(preferences),
  ])
    .then(() => {
      if (request === saveRequest && !lifecycle.signal.aborted) {
        applyAppearance()
        render()
      }
    })
    .catch(() => {
      if (request === saveRequest) {
        saveState = 'error'
        renderStatus()
      }
    })
  const transaction = pendingSave
    .catch(() => {})
    .then(async () => {
      if (replace) await api.savePreferences(snapshot)
      else await api.patchPreferences(value)
    })
  pendingSave = transaction
  let saved = false
  try {
    await transaction
    saved = true
    if (request === saveRequest) saveState = 'saved'
  } catch {
    if (request === saveRequest) saveState = 'error'
  }
  if (request === saveRequest) renderStatus()
  return saved
}

function renderStatus() {
  if (lifecycle.signal.aborted) return
  const status = root.querySelector<HTMLElement>('#save-status')
  if (!status) return
  const failure = loadFailed || saveState === 'error' || menuFailed
  const label = failure
    ? t(loadFailed ? '读取失败' : menuFailed ? '菜单更新失败' : '保存失败')
    : `v${info.version}`
  status.innerHTML = `<button class="version-entry" data-version title="${h(label)}" aria-label="${h(t('关于'))} v${h(info.version)}">v${h(info.version)}${updateState === 'available' ? '<span class="update-dot" aria-hidden="true"></span>' : ''}</button>${failure ? `<button class="icon-button danger" data-retry-${menuFailed ? 'menu' : 'save'} title="${h(label)}" aria-label="${h(t('重试'))}">${icon('warning', 13)}</button>` : ''}`
  status.querySelector('[data-retry-save]')?.addEventListener('click', () => {
    if (loadFailed) void start()
    else void patch({})
  })
  status.querySelector('[data-retry-menu]')?.addEventListener('click', () => syncNativeMenu(true))
  const version = status.querySelector<HTMLButtonElement>('[data-version]')!
  version.addEventListener('click', (event) => {
    if (event.detail > 1) return
    clearTimeout(versionClick)
    versionClick = setTimeout(() => {
      if (updateState === 'available') void downloadUpdate()
      else if (failure) repositoryShell.error(label)
      else {
        version.dataset.heart = 'true'
        heartTimer = setTimeout(() => delete version.dataset.heart, 700)
      }
    }, 250)
  })
  version.addEventListener('dblclick', () => {
    clearTimeout(versionClick)
    settingsPage = 'about'
    navigate('settings')
  })
  root
    .querySelector<HTMLElement>('[data-install-update]')
    ?.toggleAttribute('hidden', updateState !== 'downloaded')
}

function browserFullscreenSupported(): boolean {
  return Boolean(
    document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function',
  )
}
function windowButtons(): string {
  return (['minimize', 'maximize', 'fullscreen', 'close'] as const)
    .map((action) => {
      const disabled =
        !native &&
        (action !== 'fullscreen' || browserFullscreenDenied || !browserFullscreenSupported())
      const hint = disabled
        ? action === 'fullscreen'
          ? '浏览器全屏不可用'
          : '仅桌面可用'
        : WINDOW_LABELS[action]
      return `<button class="window-button ${action === 'close' ? 'close-window' : ''}" data-window="${action}" aria-label="${h(t(WINDOW_LABELS[action]))}" title="${h(t(hint))}" ${disabled ? 'disabled' : ''}>${icon(action, 14)}</button>`
    })
    .join('')
}

function render() {
  if (lifecycle.signal.aborted) return
  renderingDeferred = false
  renderedRepository = page === 'repository' ? repositoryShell.activeRoot : null
  syncNativeMenu()
  const settingsScroll =
    renderedSettingsSection === settingsPage && page === 'settings'
      ? (root.querySelector<HTMLElement>('.settings-scroll')?.scrollTop ?? 0)
      : 0
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  repositoryShell.unmountGit()
  disposeSelects?.()
  dismissDialog?.()
  dismissDialog = undefined
  const transferFocus = active?.matches('[data-import-url] button')
    ? '[data-import-url] button'
    : null
  const focusAttribute = [
    'data-theme-choice',
    'data-switch',
    'data-language',
    'data-date-format',
    'data-section',
    'data-preference',
    'data-custom-font',
    'data-font-choice',
    'data-palette',
    'data-stepper',
  ].find((attribute) => active?.hasAttribute(attribute))
  const caret =
    active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
      ? ([active.selectionStart, active.selectionEnd, active.selectionDirection] as const)
      : null
  const focusValue = focusAttribute ? active?.getAttribute(focusAttribute) : null
  const focusDelta = focusAttribute === 'data-stepper' ? active?.getAttribute('data-delta') : null
  const name = h(info.name)
  if (page === 'settings' && !settingsRenderer && !settingsLoading) {
    settingsLoading = import('./views/settings')
      .then((module) => {
        settingsRenderer = module.renderSettings
        if (!lifecycle.signal.aborted && page === 'settings') render()
      })
      .catch((error) => repositoryShell.error(error))
      .finally(() => {
        settingsLoading = undefined
      })
  }
  root.innerHTML = `<a class="skip-link" href="#main-content">${h(t('跳到内容'))}</a>
    <header class="titlebar ${info.platform === 'macos' ? 'mac' : ''}" data-tauri-drag-region><button class="window-title" data-title title="${h(repositoryText(preferences.locale, '标题操作'))}">${name}</button><span class="titlebar-page" data-tauri-drag-region>${h(t(PAGE_LABELS[page]))}</span><span class="operation-title" role="status" aria-live="polite"></span><div class="titlebar-actions"><button class="icon-button" data-home aria-label="${h(t('欢迎'))}" title="${h(t('欢迎'))}">${icon('home', 15)}</button><button class="icon-button" data-restart aria-label="${h(repositoryText(preferences.locale, '重启应用'))}" title="${h(native ? repositoryText(preferences.locale, '重启应用') : t('仅桌面可用'))}" ${native ? '' : 'disabled'}>${icon('refresh', 15)}</button><button class="icon-button" data-shell-settings aria-label="${h(t('设置'))}" title="${h(t('设置'))}">${icon('settings', 15)}</button></div>${info.platform !== 'macos' ? `<div class="window-controls">${windowButtons()}</div>` : ''}</header>
    ${repositoryShell.chrome(page)}
    <div class="workspace"><main id="main-content" tabindex="-1" class="${page === 'repository' ? 'repository-main' : ''}">${page === 'welcome' ? repositoryShell.welcome() : page === 'repository' ? '<div id="git-host"></div>' : settingsRenderer ? settingsRenderer({ preferences, info, section: settingsPage, loadFailed, updateState, updateVersion, updateDate: updater?.date() ?? '', updateNotes: updater?.notes(preferences.locale) ?? '', updateProgress, transferBusy, transferMessage, configurationUrl }) : `<div class="git-loading" role="status">${h(repositoryText(preferences.locale, '加载中'))}</div>`}</main></div>
    <footer class="statusbar"><div class="statusbar-left"><div id="save-status" role="status" aria-live="polite"></div><button class="button primary" data-install-update ${updateState === 'downloaded' ? '' : 'hidden'}>${h(repositoryText(preferences.locale, '安装更新'))}</button></div><div class="statusbar-right"><span>${info.platform === 'macos' ? 'macOS' : info.platform === 'windows' ? 'Windows' : info.platform === 'linux' ? 'Linux' : 'Web'}</span><span data-memory></span></div></footer>${configurationDialog()}`
  renderedSettingsSection = page === 'settings' ? settingsPage : null
  const restoreScroll = () => {
    const scroll = root.querySelector<HTMLElement>('.settings-scroll')
    if (scroll) scroll.scrollTop = settingsScroll
  }
  restoreScroll()
  repositoryShell.attach(root, page)
  window.dispatchEvent(new Event('gitgt:rendered'))
  clearTimeout(titleClick)
  clearTimeout(heartTimer)
  const title = root.querySelector<HTMLButtonElement>('[data-title]')!
  title.addEventListener('click', (event) => {
    if (event.detail > 1) return
    titleClick = setTimeout(() => {
      const recent = repositoryShell.state.recent[0]
      if (recent) void repositoryShell.open(recent)
      else {
        title.dataset.heart = 'true'
        heartTimer = setTimeout(() => delete title.dataset.heart, 700)
      }
    }, 250)
  })
  title.addEventListener('dblclick', () => {
    clearTimeout(titleClick)
    navigate('welcome')
  })
  root.querySelector('[data-restart]')?.addEventListener('click', () => {
    void restartApplication()
  })
  renderStatus()
  root.querySelector('.skip-link')?.addEventListener('click', (event) => {
    event.preventDefault()
    root.querySelector<HTMLElement>('#main-content')?.focus()
  })
  root
    .querySelectorAll<HTMLElement>('[data-page]')
    .forEach((button) =>
      button.addEventListener('click', () => navigate(button.dataset.page as Page)),
    )
  root.querySelectorAll<HTMLElement>('[data-section]').forEach((button) =>
    button.addEventListener('click', () => {
      settingsPage = routeFromHash('#/settings/' + button.dataset.section).section
      location.hash = '/settings/' + settingsPage
      render()
    }),
  )
  root.querySelectorAll<HTMLElement>('[data-theme-choice]').forEach((button) =>
    button.addEventListener('click', () => {
      void patch({ theme: button.dataset.themeChoice as Preferences['theme'] })
    }),
  )
  root.querySelectorAll<HTMLElement>('[data-switch]').forEach((button) =>
    button.addEventListener('click', () => {
      if (!button.hasAttribute('disabled'))
        void patch({ [button.dataset.switch!]: !preferences[button.dataset.switch!] })
    }),
  )
  root
    .querySelector<HTMLSelectElement>('[data-date-format]')
    ?.addEventListener('change', (event) => {
      void patch({ dateFormat: (event.target as HTMLSelectElement).value })
    })
  root.querySelector<HTMLSelectElement>('[data-language]')?.addEventListener('change', (event) => {
    void patch({ locale: (event.target as HTMLSelectElement).value as Preferences['locale'] })
  })
  root.querySelectorAll<HTMLSelectElement>('[data-preference]').forEach((select) =>
    select.addEventListener('change', () => {
      const key = select.dataset.preference!
      void patch({
        [key]: ['fontSize', 'fontWeight', 'uiFontSize', 'uiFontWeight'].includes(key)
          ? Number(select.value)
          : select.value,
      })
    }),
  )
  root
    .querySelectorAll<HTMLElement>('[data-font-choice]')
    .forEach((button) =>
      button.addEventListener(
        'click',
        () => void patch({ fontFamily: button.dataset.fontChoice! }),
      ),
    )
  root.querySelectorAll<HTMLElement>('[data-palette]').forEach((button) =>
    button.addEventListener(
      'click',
      () =>
        void patch({
          [button.dataset.paletteSide === 'dark' ? 'themeDark' : 'themeLight']:
            button.dataset.palette!,
          appearance: button.dataset.paletteSide === 'dark' ? 'dark' : 'light',
        }),
    ),
  )
  root.querySelectorAll<HTMLElement>('[data-stepper]').forEach((button) =>
    button.addEventListener('click', () => {
      const field = button.dataset.stepper as 'fontSize' | 'uiFontSize',
        delta = Number(button.dataset.delta),
        min = field === 'fontSize' ? 10 : 11,
        max = field === 'fontSize' ? 24 : 16
      void patch({ [field]: Math.max(min, Math.min(max, preferences[field] + delta)) })
    }),
  )
  root
    .querySelector<HTMLInputElement>('[data-custom-font]')
    ?.addEventListener('change', (event) => {
      void patch({ customFont: (event.target as HTMLInputElement).value })
    })
  root.querySelector('[data-export]')?.addEventListener('click', () => {
    void exportSettings()
  })
  root.querySelector('[data-import-file]')?.addEventListener('click', () => {
    dialogOrigin = '[data-import-file]'
    void stageImport(() => api.importSettingsFile(t('配置文件')))
  })
  root.querySelector<HTMLFormElement>('[data-import-url]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const value = root.querySelector<HTMLInputElement>('#settings-url')!.value
    configurationUrl = value
    dialogOrigin = '[data-import-url] button'
    void stageImport(() => api.readSettingsUrl(value))
  })
  root.querySelector('[data-reset]')?.addEventListener('click', async () => {
    configurationRenderer = (await import('./configuration-dialog')).configurationDialog
    dialogOrigin = '[data-reset]'
    resetRequested = true
    render()
  })
  root.querySelector('[data-dialog-cancel]')?.addEventListener('click', closeConfigurationDialog)
  root.querySelector('[data-dialog-apply]')?.addEventListener('click', async () => {
    const wasReset = resetRequested
    const gitPreferences = root.querySelector<HTMLInputElement>('[name=importGit]')?.checked
      ? importedGitPreferences
      : undefined
    const next = resetRequested
      ? { ...DEFAULT_PREFERENCES, workspace: repositoryShell.state }
      : importedPreferences
    if (next) {
      if (gitPreferences) {
        try {
          await api.importGitPreferences(gitPreferences)
        } catch (error) {
          repositoryShell.error(error)
          return
        }
      }
      importedPreferences = null
      importedGitPreferences = undefined
      resetRequested = false
      transferMessage = null
      const saved = await patch(next, true)
      transferMessage = saved ? (wasReset ? null : '配置已导入') : '保存失败'
      render()
      root.querySelector<HTMLElement>(dialogOrigin)?.focus({ preventScroll: true })
    }
  })
  let focusRestored = false
  const restoreControlFocus = () => {
    restoreScroll()
    if (focusAttribute && !focusRestored) {
      const field = root.querySelector<HTMLElement>(
        `[${focusAttribute}${focusValue ? `="${CSS.escape(focusValue)}"` : ''}]${focusDelta ? `[data-delta="${CSS.escape(focusDelta)}"]` : ''}:not(select)`,
      )
      field?.focus({ preventScroll: true })
      if (
        caret &&
        caret[0] !== null &&
        (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
      )
        field.setSelectionRange(caret[0], caret[1], caret[2] ?? undefined)
    }
    focusRestored = true
    if (transferFocus)
      root.querySelector<HTMLElement>(transferFocus)?.focus({ preventScroll: true })
    restoreScroll()
  }
  disposeSelects = enhanceSelects(root, restoreControlFocus)
  restoreControlFocus()
  const dialog = root.querySelector<HTMLDialogElement>('#configuration-dialog')
  if (dialog) {
    dialog.addEventListener('cancel', closeConfigurationDialog)
    dismissDialog = presentDialog(dialog)
  }
  root.querySelector('[data-update]')?.addEventListener('click', () => {
    void (updateState === 'available'
      ? downloadUpdate()
      : updateState === 'downloaded'
        ? installUpdate()
        : checkUpdate())
  })
  root.querySelector('[data-install-update]')?.addEventListener('click', () => void installUpdate())
  root.querySelectorAll<HTMLElement>('[data-window]').forEach((button) =>
    button.addEventListener('click', () => {
      void windowAction(button.dataset.window as Icon)
    }),
  )
}

function configurationDialog(): string {
  return (
    configurationRenderer?.(
      preferences.locale,
      importedPreferences,
      resetRequested,
      Boolean(importedGitPreferences && native),
    ) ?? ''
  )
}
function closeConfigurationDialog() {
  importedGitPreferences = undefined
  importedPreferences = null
  resetRequested = false
  render()
  root.querySelector<HTMLElement>(dialogOrigin)?.focus({ preventScroll: true })
}
async function stageImport(read: () => Promise<unknown | null>) {
  if (transferBusy) return
  transferBusy = true
  transferMessage = null
  render()
  try {
    const { importDocument, importGitPreferences } = await import('./lib/config-transfer')
    configurationRenderer = (await import('./configuration-dialog')).configurationDialog
    const value = await read()
    if (value !== null) {
      importedPreferences = importDocument(value)
      importedGitPreferences = importGitPreferences(value)
    }
  } catch {
    transferMessage = '配置导入失败'
  } finally {
    transferBusy = false
    render()
  }
}
async function exportSettings() {
  if (transferBusy) return
  transferBusy = true
  transferMessage = null
  render()
  try {
    const { exportDocument } = await import('./lib/config-transfer')
    await pendingSave.catch(() => {})
    await api.flushPreferences()
    if (
      await api.exportSettings(
        exportDocument(
          await api.loadPreferences(),
          root.querySelector<HTMLInputElement>('[name=exportGit]')?.checked && native
            ? await api.exportGitPreferences()
            : undefined,
        ),
        t('导出配置'),
      )
    )
      transferMessage = '配置已导出'
  } catch {
    transferMessage = '配置导出失败'
  } finally {
    transferBusy = false
    render()
  }
}

async function restartApplication() {
  if (!native || closing) return
  if (
    !(await repositoryShell.confirm(
      repositoryText(preferences.locale, '重启应用'),
      repositoryText(preferences.locale, '重启确认'),
    ))
  )
    return
  try {
    await pendingSave
    await api.flushPreferences()
    await api.restart()
  } catch (error) {
    repositoryShell.error(error)
  }
}

async function windowAction(action: Icon) {
  if (!native) {
    if (action === 'fullscreen' && browserFullscreenSupported() && !browserFullscreenDenied) {
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      } catch {
        browserFullscreenDenied = true
        render()
        root.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
      }
    }
    return
  }
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  const window = getCurrentWindow()
  if (action === 'minimize') await window.minimize()
  if (action === 'maximize') await window.toggleMaximize()
  if (action === 'close') {
    await pendingSave.catch(() => {})
    await window.close()
  }
  if (action === 'fullscreen') await window.setFullscreen(!(await window.isFullscreen()))
}

function updates() {
  return updater
    ? Promise.resolve(updater)
    : (updaterLoading ??= import('./shell-updates').then(
        ({ ShellUpdates }) =>
          (updater = new ShellUpdates({
            ready: () => info.updatesReady,
            flush: () => pendingSave,
            wait: () => repositoryShell.waitForIdle(),
            changed: (state, version, progress) => {
              updateState = state
              updateVersion = version
              updateProgress = progress
              if (state === 'downloading') {
                const button = root.querySelector('[data-update]')
                if (button) button.textContent = t('正在下载', { progress })
                renderStatus()
              } else render()
            },
          })),
      ))
}
async function checkUpdate() {
  await (await updates()).check()
}
async function downloadUpdate() {
  await (await updates()).download()
}
async function installUpdate() {
  await (await updates()).install()
}

// Tauri owns drag and platform-specific double-click behavior for these regions.
// Re-registering those gestures would drag/toggle the same native window twice.
colorScheme.addEventListener(
  'change',
  () => {
    if (preferences.appearance === 'system') {
      void loadAppearance(preferences).then(() => {
        if (!lifecycle.signal.aborted) applyAppearance()
      })
    }
  },
  { signal: lifecycle.signal },
)
window.addEventListener(
  'hashchange',
  () => {
    const route = routeFromHash(location.hash)
    if (route.page !== page || route.section !== settingsPage) {
      page = route.page
      settingsPage = route.section
      render()
    }
  },
  { signal: lifecycle.signal },
)
window.addEventListener(
  'pagehide',
  () => {
    updater?.dispose()
  },
  { signal: lifecycle.signal },
)

async function start() {
  const results = await Promise.allSettled([api.info(), api.loadPreferences()])
  if (results[0].status === 'fulfilled') info = results[0].value
  loadFailed = results[1].status === 'rejected'
  if (results[1].status === 'fulfilled') {
    preferences = results[1].value
    saveState = 'ready'
  }
  repositoryShell.initialize(preferences.workspace)
  const groupId = windowQuery.get('group')
  const groupTabs = groupId
    ? repositoryShell.state.tabs.filter((tab) => tab.groupId === groupId)
    : []
  if (secondaryWindow)
    repositoryShell.initialize({ ...repositoryShell.state, tabs: groupId ? groupTabs : [] })
  if (groupId && repositoryShell.state.groups.some((group) => group.id === groupId))
    repositoryShell.state.activeGroupId = groupId
  await Promise.all([
    loadShellCatalog(preferences.locale),
    loadRepositoryCatalog(preferences.locale),
    loadAppearance(preferences),
  ])
  document.title = info.name
  applyAppearance()
  render()
  if (!loadFailed)
    void import('./configuration-runtime').then(({ installConfigurationRuntime }) => {
      if (!lifecycle.signal.aborted) installConfigurationRuntime(lifecycle.signal, root, patch)
    })
  if (groupTabs[0]) await repositoryShell.open(groupTabs[0])
  const initialRepository = windowQuery.get('repository')
  if (initialRepository && native)
    await repositoryShell.open({ root: initialRepository, groupId: 'default' })
  if (
    info.updatesReady &&
    preferences.checkUpdatesOnLaunch &&
    Date.now() - preferences.lastUpdateCheckAt > 24 * 60 * 60 * 1000
  ) {
    await patch({ lastUpdateCheckAt: Date.now() })
    void checkUpdate()
  }
}
window.addEventListener(
  'git:busy',
  () => {
    if (!repositoryShell.isBusy && renderingDeferred) {
      renderingDeferred = false
      render()
    }
  },
  { signal: lifecycle.signal },
)
window.addEventListener(
  'gitgt:menu-state',
  (event) => {
    const detail = (
      event as CustomEvent<{ labels: Record<string, string>; enabled: Record<string, boolean> }>
    ).detail
    gitMenuLabels = detail.labels
    gitMenuEnabled = detail.enabled
    syncNativeMenu(true)
  },
  { signal: lifecycle.signal },
)
window.addEventListener('focus', () => syncNativeMenu(true), { signal: lifecycle.signal })
window.addEventListener(
  'gitgt:error',
  (event) => repositoryShell.error((event as CustomEvent<string>).detail),
  { signal: lifecycle.signal },
)
window.addEventListener(
  'gitgt:operation',
  (event) => {
    const text = (event as CustomEvent<string>).detail
    const label = root.querySelector<HTMLElement>('.operation-title')
    if (label) {
      label.textContent = text
      label.title = text
    }
  },
  { signal: lifecycle.signal },
)
void import('./runtime-status').then(({ installRuntimeStatus }) => {
  if (!lifecycle.signal.aborted) installRuntimeStatus(lifecycle.signal, root)
})
void start()
if (native)
  void import('@tauri-apps/api/event').then(async ({ listen }) => {
    const offPreferences = await listen<Record<string, unknown>>(
      'shell-preferences-changed',
      (event) => {
        void receiveSharedPreferences(event.payload).catch(() => {
          menuFailed = true
          renderStatus()
        })
      },
    )
    if (lifecycle.signal.aborted) offPreferences()
    else unlistenPreferences = offPreferences
    const off = await listen<string>('shell-menu', (event) => {
      if (event.payload === 'shell:about' || event.payload === 'shell:update') {
        settingsPage = 'about'
        navigate('settings')
        if (event.payload === 'shell:update') void checkUpdate()
      } else if (event.payload === 'shell:new-window')
        void api.newBlankWindow().catch((error) => repositoryShell.error(error))
      else if (event.payload === 'shell:hide')
        void api.hideApplication().catch((error) => repositoryShell.error(error))
      else if (event.payload === 'shell:close-window') void windowAction('close')
      else repositoryShell.handleMenu(event.payload)
    })
    if (lifecycle.signal.aborted) off()
    else unlistenMenu = off
  })
if (native)
  void import('@tauri-apps/api/window')
    .then(({ getCurrentWindow }) => {
      const window = getCurrentWindow()
      return window.onCloseRequested(async (event) => {
        event.preventDefault()
        if (closing) return
        closing = true
        try {
          await pendingSave
          await repositoryShell.waitForIdle()
          await api.flushPreferences()
          await window.destroy()
        } catch {
          closing = false
          saveState = 'error'
          renderStatus()
        }
      })
    })
    .then((unlisten) => {
      if (lifecycle.signal.aborted) unlisten()
      else unlistenClose = unlisten
    })
export function disposeApplication(): void {
  clearTimeout(titleClick)
  clearTimeout(versionClick)
  clearTimeout(heartTimer)
  lifecycle.abort()
  repositoryShell.dispose()
  disposeSelects?.()
  dismissDialog?.()
  unlistenClose?.()
  unlistenMenu?.()
  unlistenPreferences?.()
  updater?.dispose()
}
if (import.meta.hot) import.meta.hot.dispose(disposeApplication)
