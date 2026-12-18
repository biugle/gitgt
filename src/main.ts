import './styles.css'
import './workspace-shell.css'
import './shell-errors.css'
import { productName, productStorageNamespace, productVersion } from './lib/product'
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
import { lastUsedOpenRepository } from './lib/workspace'
import { repositoryText, loadRepositoryCatalog } from './repository-copy'
import { presentDialog } from './shared/dialog'
import { enhanceSelects } from './shared/lazy-select'
import { installErrorReporting } from './shell-errors'
import { recordCapturedError } from './lib/error-log-api'
import { installInputFocus } from './shared/input-focus'

import type { UpdateState } from './shell-updates'
installErrorReporting()
const root = document.querySelector<HTMLDivElement>('#app')!
const lifecycle = new AbortController()
installInputFocus(document, lifecycle.signal)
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
let unlistenDockRecent: (() => void) | undefined
let menuContext = ''
let gitMenuLabels: Record<string, string> = {}
let gitMenuEnabled: Record<string, boolean> = {}
let gitMenuRoot = ''
let renderingDeferred = false
let sharedPreferenceEpoch = 0
let dismissDialog: (() => void) | undefined
let disposeSelects: (() => void) | undefined
let settingsRenderer: typeof import('./views/settings').renderSettings | undefined
let settingsControls: typeof import('./views/settings').bindAppearanceControls | undefined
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
let quitting = false
let saveRequest = 0
let updateState: UpdateState = 'idle'
let updateVersion = '',
  updateProgress = ''
let updater: import('./shell-updates').ShellUpdates | undefined
let updaterLoading: Promise<import('./shell-updates').ShellUpdates> | undefined
let automaticUpdateCheck: Promise<void> | undefined
let lastAutomaticUpdateCheckAt = Number.NEGATIVE_INFINITY
const automaticUpdateCheckCooldownMs = 5 * 60 * 1000
let configurationRenderer: typeof import('./configuration-dialog').configurationDialog | undefined
let configurationUrl = ''
let transferBusy = false
let importedDocument: unknown
let importedActions: import('./lib/config-transfer').PortableActions | undefined
let importedActionsRevision = ''
let importedGitPreferences: Record<string, string> | undefined
let importedPreferences: Preferences | null = null
let resetRequested = false
let dialogOrigin = '[data-import-file]'
let browserFullscreenDenied = false
let menuLocale: Preferences['locale'] | undefined
let pendingMenu: Promise<void> = Promise.resolve()
let pendingDockMenu: Promise<void> = Promise.resolve()
let dockRecentContext = ''
let applicationReady = false
let dockRecentListenerReady = false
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
    localStorage.setItem(`${productStorageNamespace}.theme`, preferences.theme)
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
      // A settings change repaints before the new locale's lazy catalogs are ready.
      const [labels] = await Promise.all([
        import('./native-menu-labels'),
        loadShellCatalog(locale),
        loadRepositoryCatalog(locale),
      ])
      if (lifecycle.signal.aborted || locale !== menuLocale) return
      await api.syncNativeMenu(
        { ...gitMenuLabels, ...labels.nativeMenuLabels(locale) },
        page === 'repository' && Boolean(repositoryShell.activeRoot),
        gitMenuEnabled,
      )
      menuFailed = false
    } catch (error) {
      recordCapturedError(
        error,
        'native-menu-sync',
        'Could not update the application menu.',
        'warning',
      )
      menuFailed = true
    }
    renderStatus()
  })
}

function syncDockRecentMenu(force = false) {
  if (!native || info.platform !== 'macos' || !applicationReady || !dockRecentListenerReady) return
  const activeProject = repositoryShell.state.tabs.find(
    ({ root }) => root === repositoryShell.activeRoot,
  )
  const recent = repositoryShell.state.recent.slice(0, 100).map(({ name, root }) => [name, root])
  const context = JSON.stringify([
    preferences.locale,
    activeProject ? [activeProject.name, activeProject.root] : null,
    recent,
  ])
  if (!force && dockRecentContext === context) return
  dockRecentContext = context
  const locale = preferences.locale
  pendingDockMenu = pendingDockMenu
    .catch(() => {})
    .then(async () => {
      if (lifecycle.signal.aborted || context !== dockRecentContext) return
      try {
        await loadRepositoryCatalog(locale)
        if (lifecycle.signal.aborted || context !== dockRecentContext) return
        await api.syncDockRecentProjects(
          activeProject ? { name: activeProject.name, root: activeProject.root } : null,
          repositoryText(locale, '已打开'),
          repositoryText(locale, '最近打开'),
          repositoryText(locale, '新建窗口'),
          translate(locale, '全屏'),
          repositoryText(locale, '重启应用'),
          repositoryText(locale, '没有最近仓库'),
        )
      } catch (error) {
        recordCapturedError(
          error,
          'dock-menu-sync',
          'Could not update the macOS Dock recent-project menu.',
          'warning',
        )
        console.error('Could not update the macOS Dock recent-project menu.', error)
      }
    })
}

let renderedRepository: string | null = null
function navigate(next: Page) {
  const enteringSettings = next === 'settings' && page !== 'settings'
  const sameRepository =
    page === 'repository' && next === page && renderedRepository === repositoryShell.activeRoot
  page = next
  location.hash = `/${next}${next === 'settings' ? '/' + settingsPage : ''}`
  if (!sameRepository) render()
  if (enteringSettings) checkUpdatesAutomatically()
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
    .catch((error) => {
      if (request === saveRequest) {
        recordCapturedError(
          error,
          'preference-render',
          'Could not refresh settings after a change.',
        )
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
  } catch (error) {
    recordCapturedError(
      error,
      replace ? 'preferences-import-save' : 'preferences-save',
      replace ? 'Could not save imported preferences.' : 'Could not save preferences.',
    )
    if (request === saveRequest) saveState = 'error'
  }
  if (request === saveRequest) renderStatus()
  return saved
}

function renderStatus() {
  if (lifecycle.signal.aborted) return
  if (updateState === 'downloading')
    updater?.showProgress(root, t('正在下载', { progress: updateProgress }))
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
}

/** Refresh update chrome without replacing an active repository or editing form. */
function renderUpdateState() {
  if (page === 'settings' && settingsPage === 'about') {
    render()
    return
  }
  renderStatus()
  const install = root.querySelector<HTMLButtonElement>('.statusbar [data-install-update]')
  if (!install) return
  install.hidden = updateState !== 'downloaded'
  install.disabled = false
  if (updateState === 'downloaded')
    install.textContent = repositoryText(preferences.locale, '安装更新')
}

function browserFullscreenSupported(): boolean {
  return Boolean(
    document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function',
  )
}
function windowButtons(): string {
  return (
    info.platform === 'windows'
      ? (['minimize', 'maximize', 'close'] as const)
      : (['minimize', 'maximize', 'fullscreen', 'close'] as const)
  )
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
  syncDockRecentMenu()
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
  const activeRepository = repositoryShell.state.tabs.find(
    (tab) => tab.root === repositoryShell.activeRoot,
  )
  const repositoryListLabel = repositoryText(preferences.locale, '所有本地项目')
  const pageTitle =
    page === 'repository' && activeRepository
      ? `<button class="titlebar-page project-switch" data-all-repositories aria-label="${h(repositoryListLabel)}" title="${h(activeRepository.name)}">${h(activeRepository.name)}</button>`
      : `<span class="titlebar-page" data-tauri-drag-region>${h(t(PAGE_LABELS[page]))}</span>`
  if (page === 'settings' && !settingsRenderer && !settingsLoading) {
    settingsLoading = import('./views/settings')
      .then((module) => {
        settingsRenderer = module.renderSettings
        settingsControls = module.bindAppearanceControls
        if (!lifecycle.signal.aborted && page === 'settings') render()
      })
      .catch((error) => repositoryShell.error(error))
      .finally(() => {
        settingsLoading = undefined
      })
  }
  const restartLabel = repositoryText(preferences.locale, '重启应用')
  const restartTitle = native ? restartLabel : t('仅桌面可用')
  root.innerHTML = `<a class="skip-link" href="#main-content">${h(t('跳到内容'))}</a>
    <header class="titlebar ${info.platform === 'macos' ? 'mac' : ''}" data-tauri-drag-region><button class="window-title" data-title title="${h(repositoryText(preferences.locale, '标题操作'))}">${name}</button>${pageTitle}<span class="operation-title" role="status" aria-live="polite"></span><div class="titlebar-actions"><button class="icon-button" data-home aria-label="${h(t('欢迎'))}" title="${h(t('欢迎'))}">${icon('home', 15)}</button><button class="icon-button" data-restart aria-label="${h(restartLabel)}" title="${h(restartTitle)}" ${native ? '' : 'disabled'}>${icon('restart', 15)}</button><button class="icon-button" data-shell-settings aria-label="${h(t('设置'))}" title="${h(t('设置'))}">${icon('settings', 15)}</button></div>${info.platform !== 'macos' ? `<div class="window-controls">${windowButtons()}</div>` : ''}</header>
    ${repositoryShell.chrome(page)}
    <div class="workspace"><main id="main-content" tabindex="-1" class="${page === 'repository' ? 'repository-main' : ''}">${page === 'welcome' ? repositoryShell.welcome() : page === 'repository' ? '<div id="git-host"></div>' : settingsRenderer ? settingsRenderer({ preferences, info, section: settingsPage, loadFailed, updateState, updateVersion, updateDate: updater?.date() ?? '', updateNotes: updater?.notes(preferences.locale) ?? '', updateProgress, transferBusy, configurationUrl }) : `<div class="git-loading" role="status">${h(repositoryText(preferences.locale, '加载中'))}</div>`}</main></div>
    <footer class="statusbar"><div class="statusbar-left"><div id="save-status" role="status" aria-live="polite"></div><button class="button primary" data-install-update ${updateState === 'downloaded' ? '' : 'hidden'}>${h(repositoryText(preferences.locale, '安装更新'))}</button></div><div class="statusbar-right"><span>${info.platform === 'macos' ? 'macOS' : info.platform === 'windows' ? 'Windows' : 'Web'}</span><span data-memory></span></div></footer>${configurationDialog()}`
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
  root.querySelectorAll<HTMLElement>('[data-section]').forEach((button) =>
    button.addEventListener('click', () => {
      settingsPage = routeFromHash('#/settings/' + button.dataset.section).section
      location.hash = '/settings/' + settingsPage
      render()
    }),
  )
  settingsControls?.(root, preferences, patch)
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
    if (transferBusy) return
    const wasReset = resetRequested
    const gitPreferences = root.querySelector<HTMLInputElement>('[name=importGit]')?.checked
      ? importedGitPreferences
      : undefined
    transferBusy = true
    try {
      const { applyConfiguration } = await import('./configuration-apply')
      const skipped = await applyConfiguration({
        reset: wasReset,
        document: importedDocument,
        preferences,
        workspace: repositoryShell.state,
        git: gitPreferences,
        actions: importedActions,
        revision: importedActionsRevision,
        actionsSaved: (revision) => {
          importedActionsRevision = revision
        },
        platform: info.platform,
        native,
        loadFailed,
        save: (next) => patch(next, true),
        saveError: t('保存失败'),
      })
      importedPreferences = null
      importedGitPreferences = undefined
      importedActions = undefined
      importedActionsRevision = ''
      importedDocument = undefined
      resetRequested = false
      const { notify } = await import('./shared/notice')
      notify(
        t(skipped ? '配置已导入脚本已跳过' : wasReset ? '配置已恢复' : '配置已导入'),
        skipped ? 'warning' : 'success',
      )
      render()
      root.querySelector<HTMLElement>(dialogOrigin)?.focus({ preventScroll: true })
    } catch (error) {
      repositoryShell.error(error)
    } finally {
      transferBusy = false
      render()
      if (!importedPreferences && !resetRequested)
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
  const openTitleMenu = (event: Event) => {
    event.preventDefault()
    const trigger = event.currentTarget
    const title =
      trigger instanceof HTMLElement && trigger.matches('.project-switch')
        ? (activeRepository?.name ?? info.name)
        : info.name
    void import('./title-menu').then(({ titleMenu }) =>
      titleMenu({
        name: title,
        locale: preferences.locale,
        native,
        git: page === 'repository',
        labels: gitMenuLabels,
        enabled: () => (gitMenuRoot === repositoryShell.activeRoot ? gitMenuEnabled : {}),
        action: handleMenuAction,
        menu: (title, items) =>
          repositoryShell.menu(title, items, undefined, {
            x: (event as MouseEvent).clientX,
            y: (event as MouseEvent).clientY,
          }),
      }),
    )
  }
  root.querySelector('[data-title]')?.addEventListener('contextmenu', openTitleMenu)
  root.querySelector('.project-switch')?.addEventListener('contextmenu', openTitleMenu)
  root.querySelector('[data-update]')?.addEventListener('click', () => {
    void (updateState === 'available' ? downloadUpdate() : checkAndMaybeDownloadUpdate())
  })
  root
    .querySelectorAll('[data-install-update]')
    .forEach((button) => button.addEventListener('click', () => void installUpdate()))
  root.querySelectorAll<HTMLElement>('[data-window]').forEach((button) =>
    button.addEventListener('click', () => {
      if (info.platform !== 'windows' || button.dataset.window !== 'maximize')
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
  importedDocument = undefined
  importedActions = undefined
  importedActionsRevision = ''
  resetRequested = false
  render()
  root.querySelector<HTMLElement>(dialogOrigin)?.focus({ preventScroll: true })
}
async function stageImport(read: () => Promise<unknown | null>) {
  if (transferBusy) return
  transferBusy = true
  render()
  try {
    configurationRenderer = (await import('./configuration-dialog')).configurationDialog
    const value = await read()
    if (value !== null) {
      const { prepareConfigurationImport } = await import('./configuration-import')
      const staged = await prepareConfigurationImport(value, preferences, info.platform, native)
      importedDocument = value
      importedPreferences = staged.preferences
      importedActions = staged.actions
      importedActionsRevision = staged.actionsRevision
      importedGitPreferences = staged.gitPreferences
    }
  } catch (error) {
    recordCapturedError(error, 'configuration-import', t('配置导入失败'))
    const { notify } = await import('./shared/notice')
    notify(t('配置导入失败'), 'error')
  } finally {
    transferBusy = false
    render()
  }
}
async function exportSettings() {
  if (transferBusy) return
  transferBusy = true
  render()
  try {
    const [{ exportDocument, PORTABLE_ACTIONS_ADVANCED_VERSION }, actionApi] = await Promise.all([
      import('./lib/config-transfer'),
      import('./lib/action-environment-api'),
    ])
    const actions = native ? await actionApi.exportActions() : undefined
    const actionEnvironments = native ? await actionApi.exportActionEnvironments() : undefined
    await pendingSave.catch(() => {})
    await api.flushPreferences()
    if (
      await api.exportSettings(
        exportDocument(
          await api.loadPreferences(),
          root.querySelector<HTMLInputElement>('[name=exportGit]')?.checked && native
            ? await api.exportGitPreferences()
            : undefined,
          actions
            ? {
                platform: info.platform,
                actions: actions.actions,
                showOutput: actions.showOutput,
                advancedSettingsVersion: PORTABLE_ACTIONS_ADVANCED_VERSION,
              }
            : undefined,
          actionEnvironments,
        ),
        t('导出配置'),
      )
    )
      (await import('./shared/notice')).notify(t('配置已导出'), 'success')
  } catch (error) {
    recordCapturedError(error, 'configuration-export', t('配置导出失败'))
    ;(await import('./shared/notice')).notify(t('配置导出失败'), 'error')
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

async function quitApplication() {
  if (!native || closing || quitting) return
  if (
    !(await repositoryShell.confirm(
      repositoryText(preferences.locale, '完全退出应用'),
      repositoryText(preferences.locale, '完全退出确认'),
      true,
    ))
  )
    return
  quitting = true
  try {
    await pendingSave
    await api.flushPreferences()
    await api.quitApplication()
  } catch (error) {
    quitting = false
    repositoryShell.error(error)
  }
}

async function windowAction(action: Icon) {
  if (
    !native &&
    action === 'fullscreen' &&
    (!browserFullscreenSupported() || browserFullscreenDenied)
  )
    return
  const controls = await import('./window-controls')
  await controls.windowAction(
    action,
    () => pendingSave.catch(() => {}),
    () => {
      browserFullscreenDenied = true
      render()
      root.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
    },
  )
}

function updates() {
  return updater
    ? Promise.resolve(updater)
    : (updaterLoading ??= import('./shell-updates')
        .then(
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
                  updater?.showProgress(root, t('正在下载', { progress }))
                } else renderUpdateState()
              },
            })),
        )
        .catch((error) => {
          updaterLoading = undefined
          throw error
        }))
}
async function checkUpdate() {
  try {
    await (await updates()).check()
    if (updateState === 'error') lastAutomaticUpdateCheckAt = Number.NEGATIVE_INFINITY
    else if (updateState !== 'idle' && updateState !== 'checking')
      lastAutomaticUpdateCheckAt = Date.now()
  } catch (error) {
    if (lifecycle.signal.aborted) return
    updateState = 'error'
    lastAutomaticUpdateCheckAt = Number.NEGATIVE_INFINITY
    recordCapturedError(error, 'update-check', 'Could not initialize the update checker.')
    renderUpdateState()
  }
}
/** An update check may fetch the package; installing always stays a user action. */
async function checkAndMaybeDownloadUpdate() {
  await checkUpdate()
  if (updateState === 'available' && preferences.downloadUpdatesAutomatically)
    await downloadUpdate()
}
/** Check at launch and on settings entry without repeatedly polling on rapid page visits. */
function checkUpdatesAutomatically() {
  if (!info.updatesReady || lifecycle.signal.aborted) return
  if (automaticUpdateCheck) return
  if (Date.now() - lastAutomaticUpdateCheckAt < automaticUpdateCheckCooldownMs) return
  automaticUpdateCheck = checkAndMaybeDownloadUpdate()
    .catch((error) => {
      if (lifecycle.signal.aborted) return
      updateState = 'error'
      lastAutomaticUpdateCheckAt = Number.NEGATIVE_INFINITY
      recordCapturedError(error, 'update-check', 'Could not check for application updates.')
      renderUpdateState()
    })
    .finally(() => {
      automaticUpdateCheck = undefined
    })
}
async function downloadUpdate() {
  await (await updates()).download()
}
async function installUpdate() {
  await (await updates()).install()
}

function handleMenuAction(action: string) {
  if (action === 'shell:quit-application') {
    void quitApplication()
    return
  }
  if (action === 'shell:restart') {
    void restartApplication()
    return
  }
  if (action === 'shell:about' || action === 'shell:update') {
    settingsPage = 'about'
    navigate('settings')
    if (action === 'shell:update') void checkAndMaybeDownloadUpdate()
  } else if (action === 'shell:new-window')
    void api.newBlankWindow().catch((error) => repositoryShell.error(error))
  else if (action === 'shell:hide')
    void api.hideApplication().catch((error) => repositoryShell.error(error))
  else if (action === 'shell:close-window' || action === 'shell:fullscreen')
    void windowAction(action === 'shell:fullscreen' ? 'fullscreen' : 'close')
  else repositoryShell.handleMenu(action)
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
    const enteringSettings = route.page === 'settings' && page !== 'settings'
    if (route.page !== page || route.section !== settingsPage) {
      page = route.page
      settingsPage = route.section
      render()
    }
    if (enteringSettings) checkUpdatesAutomatically()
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
  else
    recordCapturedError(
      results[0].reason,
      'application-info-load',
      'Could not load application info.',
    )
  loadFailed = results[1].status === 'rejected'
  if (results[1].status === 'fulfilled') {
    preferences = results[1].value
    saveState = 'ready'
  } else recordCapturedError(results[1].reason, 'preferences-load', 'Could not load preferences.')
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
  if (native && info.platform === 'windows')
    void import('./window-controls')
      .then(({ installWindowsChrome }) =>
        installWindowsChrome(lifecycle.signal, root, (action) => void windowAction(action)),
      )
      .catch((error) => repositoryShell.error(error))
  if (!loadFailed)
    void import('./configuration-runtime').then(({ installConfigurationRuntime }) => {
      if (!lifecycle.signal.aborted) installConfigurationRuntime(lifecycle.signal, root, patch)
    })
  if (page === 'settings' || (info.updatesReady && preferences.checkUpdatesOnLaunch))
    checkUpdatesAutomatically()
  const initialRepository = windowQuery.get('repository')
  if (groupTabs[0]) {
    await repositoryShell.open(groupTabs[0])
  } else if (initialRepository && native) {
    await repositoryShell.open({ root: initialRepository, groupId: 'default' })
  } else if (native && !secondaryWindow) {
    const lastUsed = lastUsedOpenRepository(repositoryShell.state)
    if (lastUsed) await repositoryShell.open(lastUsed)
  }
  applicationReady = true
  syncDockRecentMenu(true)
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
      event as CustomEvent<{
        root?: string
        labels: Record<string, string>
        enabled: Record<string, boolean>
      }>
    ).detail
    const active = repositoryShell.activeRoot
    if (detail.root && active && detail.root !== active) return
    gitMenuRoot = active || ''
    gitMenuLabels = detail.labels
    gitMenuEnabled = (active && detail.enabled) || {}
    syncNativeMenu(true)
  },
  { signal: lifecycle.signal },
)
window.addEventListener(
  'focus',
  () => {
    syncNativeMenu(true)
    syncDockRecentMenu(true)
  },
  { signal: lifecycle.signal },
)
window.addEventListener(
  'gitgt:error',
  (event) => repositoryShell.error((event as CustomEvent<string>).detail),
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
        void receiveSharedPreferences(event.payload).catch((error) => {
          recordCapturedError(
            error,
            'shared-preferences-sync',
            'Could not apply shared preferences.',
          )
          menuFailed = true
          renderStatus()
        })
      },
    )
    if (lifecycle.signal.aborted) offPreferences()
    else unlistenPreferences = offPreferences
    const off = await listen<string>('shell-menu', (event) => {
      handleMenuAction(event.payload)
    })
    if (lifecycle.signal.aborted) off()
    else unlistenMenu = off
    const offDockRecent = await listen<string>('shell-open-recent', (event) => {
      const candidate = repositoryShell.state.recent.find((repo) => repo.root === event.payload)
      void repositoryShell.open(candidate ?? { root: event.payload, groupId: 'default' })
    })
    if (lifecycle.signal.aborted) offDockRecent()
    else {
      unlistenDockRecent = offDockRecent
      dockRecentListenerReady = true
      syncDockRecentMenu(true)
    }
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
        } catch (error) {
          recordCapturedError(
            error,
            'window-close-save',
            'Could not save application state before closing.',
          )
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
  unlistenDockRecent?.()
  updater?.dispose()
}
if (import.meta.hot) import.meta.hot.dispose(disposeApplication)
