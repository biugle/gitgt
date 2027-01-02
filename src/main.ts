import './styles.css'
import './workspace-shell.css'
import './shell-errors.css'
import {
  currentWindowTarget,
  releaseOnAbort,
  windowEvents,
  type EventCallback,
} from './lib/window-events'
import { productName, productStorageNamespace, productVersion } from './lib/product'
import { api, native, type AppInfo, type UpdateState } from './lib/api'
import type { UpdateController } from './update-controller'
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
import { UpdatePreparationBlockedError, WorkspaceShell } from './workspace-shell'
import { hasEditor, requestEditorClose } from './features/editor/guard'
import { waitForEditorRelease } from './features/editor/session'
import { lastUsedOpenRepository } from './lib/workspace'
import { repositoryText, loadRepositoryCatalog } from './repository-copy'
import { presentDialog } from './shared/dialog'
import { enhanceSelects } from './shared/lazy-select'
import { installErrorReporting } from './shell-errors'
import { recordCapturedError } from './lib/error-log-api'
import { installInputFocus } from './shared/input-focus'
import { isWindowForeground } from './lib/application-visibility'
import { accessibleAiGradient } from './features/ai/preferences'
import { markAiActivationPending } from './features/ai/motion'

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
let unsaved: Partial<Preferences> | undefined
let retryReplacement = false
let pendingAiEnable: Promise<void> | undefined
let pendingSave: Promise<void> = Promise.resolve()
let loadFailed = false
let closing = false
let quitting = false
let saveRequest = 0
let updateState: UpdateState = 'idle'
let updateVersion = '',
  updateProgress = '',
  updateDate = '',
  updateNotes = ''
let updateController: UpdateController | undefined
let updateControllerLoading: Promise<UpdateController | undefined> | undefined
let updateInstallPreparing = false
let transfer:
  ReturnType<typeof import('./configuration-transfer').createConfigurationTransfer> | undefined
let browserFullscreenDenied = false
let menuLocale: Preferences['locale'] | undefined
let pendingMenu: Promise<void> = Promise.resolve()
let pendingDockMenu: Promise<void> = Promise.resolve()
let dockRecentContext = ''
let applicationReady = false
let dockRecentListenerReady = false
let menuFailed = false
const failedListeners: (() => Promise<void>)[] = []
let shellMascot: ReturnType<typeof import('./features/ai/ShellMascot').mountShellMascot> | undefined
let mascotSlot: HTMLElement | null = null
const PAGE_LABELS: Record<Page, Key> = {
  welcome: '欢迎',
  repository: '项目仓库',
  settings: '设置',
  hosted: '项目仓库',
}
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
  presentation: () => ({
    fontSize: preferences.fontSize,
    gitSyntaxHighlight: preferences.gitSyntaxHighlight,
    builtinTextEditor: preferences.builtinTextEditor,
    showFileEncoding: preferences.showFileEncoding,
    graphDensity: (preferences as Record<string, unknown>).graphDensity,
  }),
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
  const appearanceKeys = [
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
  ] as const
  const previous = preferences
  const workspaceChanged =
    'workspace' in value &&
    JSON.stringify(value.workspace) !== JSON.stringify(repositoryShell.state)
  if (workspaceChanged) repositoryShell.receiveWorkspace(value.workspace)
  const next = normalizePreferences({ ...preferences, ...value, workspace: repositoryShell.state })
  const appearanceChanged = appearanceKeys.some((key) => previous[key] !== next[key])
  const updatePreferencesChanged =
    previous.checkUpdatesOnLaunch !== next.checkUpdatesOnLaunch ||
    previous.downloadUpdatesAutomatically !== next.downloadUpdatesAutomatically
  const menuBarChanged =
    'menuBarEnabled' in value ||
    'menuBarIcon' in value ||
    previous.ai.statusBar !== next.ai.statusBar ||
    previous.ai.enabled !== next.ai.enabled ||
    previous.ai.agent !== next.ai.agent
  const shouldDownloadAvailableUpdate =
    !previous.downloadUpdatesAutomatically &&
    next.downloadUpdatesAutomatically &&
    updateState === 'available'
  preferences = next
  if (next.ai.enabled !== previous.ai.enabled) {
    markAiActivationPending(next.ai.enabled)
    refreshAiAvailability(true)
  }
  if (menuBarChanged || (next.menuBarEnabled && 'workspace' in value)) syncDockRecentMenu(true)
  window.dispatchEvent(new CustomEvent('gitgt:preferences', { detail: next }))
  if (!appearanceChanged) {
    if (
      workspaceChanged ||
      updatePreferencesChanged ||
      previous.builtinTextEditor !== next.builtinTextEditor ||
      previous.showFileEncoding !== next.showFileEncoding ||
      menuBarChanged ||
      previous.ai.aoraEnabled !== next.ai.aoraEnabled
    )
      render()
    if (shouldDownloadAvailableUpdate && updateController?.isOwner) void downloadUpdate()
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
  if (shouldDownloadAvailableUpdate && updateController?.isOwner) void downloadUpdate()
}

function applyAppearance() {
  syncNativeMenu()
  applyTypography(preferences)
  const dark = applyPalette(preferences, colorScheme.matches)
  const element = document.documentElement
  const colors = accessibleAiGradient(
    preferences.ai,
    element.style.getPropertyValue('--c-panel'),
    dark,
  ).match(/#[\da-f]{6}/gi)
  if (colors) {
    element.style.setProperty('--ai-motion-color', colors[0])
    element.style.setProperty('--ai-motion-second', colors[colors.length - 1])
  }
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
  const context = `${preferences.locale}:${page === 'repository' ? repositoryShell.activeRoot : page === 'hosted' ? 'hosted-' + Boolean(repositoryShell.hosted?.project) : ''}`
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
        page === 'hosted'
          ? { 'shell:close-tab': Boolean(repositoryShell.hosted?.project) }
          : gitMenuEnabled,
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

let aiDetectionPending = false
function refreshAiAvailability(force = false) {
  if (!native || !preferences.ai.enabled || pendingAiEnable) return
  if (!isWindowForeground()) {
    aiDetectionPending ||= force
    return
  }
  const refresh = force || aiDetectionPending
  aiDetectionPending = false
  void import('./features/ai/models')
    .then(({ discoverAgents }) => {
      if (!preferences.ai.enabled) return
      if (!isWindowForeground()) {
        aiDetectionPending ||= refresh
        return
      }
      return discoverAgents(refresh)
    })
    .catch(() => {})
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
    preferences.menuBarEnabled && [
      preferences.menuBarIcon,
      preferences.ai.enabled,
      preferences.ai.agent,
      preferences.ai.statusBar,
      repositoryShell.state.tabs,
    ],
  ])
  if (!force && dockRecentContext === context) return
  dockRecentContext = context
  const locale = preferences.locale
  pendingDockMenu = pendingDockMenu
    .catch(() => {})
    .then(async () => {
      if (lifecycle.signal.aborted || context !== dockRecentContext) return
      try {
        const [labels] = await Promise.all([
          import('./native-menu-labels'),
          loadRepositoryCatalog(locale),
          loadShellCatalog(locale),
        ])
        if (lifecycle.signal.aborted || context !== dockRecentContext) return
        await api.syncDockRecentProjects(
          activeProject ? { name: activeProject.name, root: activeProject.root } : null,
          ...labels.dockMenuLabels(locale, preferences.menuBarEnabled),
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
async function navigate(next: Page, checkOnEntry = true) {
  const enteringSettings = next === 'settings' && page !== 'settings'
  const sameRepository =
    page === 'repository' && next === page && renderedRepository === repositoryShell.activeRoot
  if (!sameRepository && hasEditor() && !(await requestEditorClose())) return
  if (lifecycle.signal.aborted) return
  page = next
  location.hash = `/${next}${next === 'settings' ? '/' + settingsPage : ''}`
  if (!sameRepository) render()
  if (enteringSettings && checkOnEntry) checkUpdatesAutomatically()
  document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
}

async function patch(value: Partial<Preferences>, replace = false): Promise<boolean> {
  if ('theme' in value && !('appearance' in value)) value = { ...value, appearance: value.theme }
  if (loadFailed && !replace) return false
  if (replace) loadFailed = false
  const wasAiEnabled = preferences.ai.enabled
  const aiOnly = !replace && Object.keys(value).length === 1 && 'ai' in value
  preferences = normalizePreferences(replace ? value : { ...preferences, ...value })
  if (preferences.ai.enabled !== wasAiEnabled) markAiActivationPending(preferences.ai.enabled)
  if (replace && 'workspace' in value) repositoryShell.initialize(value.workspace)
  const snapshot = { ...preferences }
  const request = ++saveRequest
  const transaction = pendingSave
    .catch(() => {})
    .then(async () => {
      // Merge only edits that failed, in queue order. A later edit wins on the same key.
      const full = replace || retryReplacement
      const changes = full ? snapshot : { ...unsaved, ...value }
      try {
        if (full) await api.savePreferences(snapshot)
        else await api.patchPreferences(changes)
        unsaved = undefined
        retryReplacement = false
      } catch (error) {
        unsaved = changes
        retryReplacement = full
        throw error
      }
    })
  pendingSave = transaction
  const enabling = preferences.ai.enabled && !wasAiEnabled
  if (enabling) pendingAiEnable = transaction
  if (!preferences.ai.enabled) pendingAiEnable = undefined
  applyAppearance()
  saveState = 'saving'
  render()
  if (!aiOnly)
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
  if (pendingAiEnable === transaction) pendingAiEnable = undefined
  if (request === saveRequest) renderStatus()
  if (saved && 'ai' in value) {
    if (enabling) refreshAiAvailability()
    window.dispatchEvent(new CustomEvent('gitgt:preferences', { detail: preferences }))
    syncDockRecentMenu(true)
  }
  if (saved && preferences.downloadUpdatesAutomatically && updateState === 'available')
    void downloadUpdate()
  return saved
}

function mascotProps() {
  return {
    locale: preferences.locale,
    root: page === 'repository' ? repositoryShell.activeRoot : null,
    update: { state: updateState, version: updateVersion, progress: updateProgress },
  }
}

function statusFailure() {
  if (loadFailed) return { action: 'save', title: t('读取失败') }
  if (saveState === 'error') return { action: 'save', title: t('保存失败') }
  if (menuFailed) return { action: 'menu', title: t('菜单更新失败') }
  if (failedListeners.length) return { action: 'events', title: t('窗口初始化未完成') }
}

function renderStatus() {
  if (lifecycle.signal.aborted) return
  if (updateState === 'downloading')
    updateController?.showProgress(root, t('正在下载', { progress: updateProgress }))
  const status = root.querySelector<HTMLElement>('#save-status')
  if (!status) return
  const failure = statusFailure()
  const label = failure?.title ?? `v${info.version}`
  status.innerHTML = `<button class="version-entry" data-version title="${h(label)}" aria-label="${h(t('关于'))} v${h(info.version)}">v${h(info.version)}${updateState === 'available' ? '<span class="update-dot" aria-hidden="true"></span>' : ''}</button>${failure ? `<button class="icon-button danger" data-retry-${failure.action} title="${h(label)}" aria-label="${h(t('重试'))}">${icon('warning', 13)}</button>` : ''}`
  status.querySelector('[data-retry-save]')?.addEventListener('click', () => {
    if (loadFailed) void start()
    else void patch({})
  })
  status.querySelector('[data-retry-menu]')?.addEventListener('click', () => syncNativeMenu(true))
  status.querySelector('[data-retry-events]')?.addEventListener('click', () => {
    const pending = failedListeners.splice(0)
    renderStatus()
    for (const register of pending) void register()
  })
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
  // Preference and workspace broadcasts must not unmount a live document.
  if (hasEditor()) {
    renderingDeferred = true
    return
  }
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
    'data-ai-switch',
    'data-ai-icon',
    'data-ai-color',
    'data-ai-custom-color',
    'data-ai-prompt',
    'data-ai-context-days',
    'data-language',
    'data-date-format',
    'data-section',
    'data-preference',
    'data-custom-font',
    'data-font-choice',
    'data-menu-bar-icon',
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
    page === 'hosted' && repositoryShell.hosted?.title
      ? repositoryShell.hosted.titleButton()
      : page === 'repository' && activeRepository
        ? `<button class="titlebar-page project-switch" data-all-repositories aria-label="${h(repositoryListLabel)}" title="${h(activeRepository.name)}">${h(activeRepository.name)}</button>`
        : `<span class="titlebar-page" data-tauri-drag-region>${h(t(PAGE_LABELS[page]))}</span>`
  if (page === 'settings' && !settingsRenderer && !settingsLoading) {
    settingsLoading = import('./views/settings')
      .then((module) => {
        settingsRenderer = module.renderSettings
        settingsControls = module.bindAppearanceControls
        transfer = module.createConfigurationTransfer({
          root,
          t,
          render,
          repositoryShell,
          platform: info.platform,
          preferences: () => preferences,
          pendingSave: () => pendingSave,
          loadFailed: () => loadFailed,
          save: (next) => patch(next, true),
        })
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
    <div class="workspace"><main id="main-content" tabindex="-1" class="${page === 'repository' || page === 'hosted' ? 'repository-main' : ''}">${page === 'hosted' ? '<div id="hosted-host"></div>' : page === 'welcome' ? repositoryShell.welcome() : page === 'repository' ? '<div id="git-host"></div>' : settingsRenderer ? settingsRenderer({ preferences, info, section: settingsPage, loadFailed, updateState, updateVersion, updateDate, updateNotes: updateNotesForLocale(), updateProgress, transferBusy: transfer?.busy ?? false, configurationUrl: transfer?.url ?? '' }) : `<div class="git-loading" role="status">${h(repositoryText(preferences.locale, '加载中'))}</div>`}</main></div>
    <footer class="statusbar"><div class="statusbar-left"><div id="save-status" role="status" aria-live="polite"></div><span data-ai-mascot-slot></span><button class="button primary" data-install-update ${updateState === 'downloaded' ? '' : 'hidden'}>${h(repositoryText(preferences.locale, '安装更新'))}</button></div><div class="statusbar-right"><span>${info.platform === 'macos' ? 'macOS' : info.platform === 'windows' ? 'Windows' : info.platform === 'linux' ? 'Linux' : 'Web'}</span><span data-memory></span></div></footer>${transfer?.dialog() ?? ''}`
  renderedSettingsSection = page === 'settings' ? settingsPage : null
  const restoreScroll = () => {
    const scroll = root.querySelector<HTMLElement>('.settings-scroll')
    if (scroll) scroll.scrollTop = settingsScroll
  }
  restoreScroll()
  repositoryShell.attach(root, page)
  const newSlot = root.querySelector<HTMLElement>('[data-ai-mascot-slot]')!
  if (preferences.ai.aoraEnabled) {
    if (mascotSlot) newSlot.replaceWith(mascotSlot)
    else mascotSlot = newSlot
    const slot = mascotSlot
    if (shellMascot) shellMascot.render(mascotProps())
    else
      void import('./features/ai/ShellMascot')
        .then(({ mountShellMascot }) => {
          if (lifecycle.signal.aborted || slot !== mascotSlot || !slot.isConnected || shellMascot)
            return
          shellMascot = mountShellMascot(slot)
          shellMascot.render(mascotProps())
        })
        .catch(() => {})
  } else {
    if (mascotSlot && shellMascot) {
      newSlot.replaceWith(mascotSlot)
      shellMascot.leave(() => {
        shellMascot?.dispose()
        shellMascot = undefined
        mascotSlot = null
      })
    } else mascotSlot = null
  }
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
  settingsControls?.(root, preferences, patch, pendingAiEnable, lifecycle.signal)
  transfer?.bind()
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
    if (transfer) dialog.addEventListener('cancel', transfer.close)
    dismissDialog = presentDialog(dialog)
  }
  const openTitleMenu = (event: Event) => {
    event.preventDefault()
    const trigger = event.currentTarget
    const title =
      trigger instanceof HTMLElement && trigger.matches('.project-switch')
        ? ((page === 'hosted' ? repositoryShell.hosted?.title : activeRepository?.name) ??
          info.name)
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

async function finishEditorSession() {
  if (hasEditor() && !(await requestEditorClose())) return false
  await waitForEditorRelease()
  return true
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
    await repositoryShell.waitForIdle()
    await pendingSave
    await api.flushPreferences()
    if (!(await finishEditorSession())) return
    if ((await api.restart()) === false) repositoryShell.error(t('请先关闭文本编辑器'))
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
    await repositoryShell.waitForIdle()
    await pendingSave
    await api.flushPreferences()
    if (!(await finishEditorSession())) {
      quitting = false
      return
    }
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

function setUpdateInstallPreparing(preparing: boolean) {
  updateInstallPreparing = preparing
  root.inert = preparing
  document.body.inert = preparing
}

function updateNotesForLocale(): string {
  return updateController?.notes(preferences.locale) ?? updateNotes
}

function reportUpdateFailure(error: unknown, source: string) {
  if (lifecycle.signal.aborted) return
  updateState = 'error'
  if (preferences.ai.aoraEnabled) shellMascot?.render(mascotProps())
  recordCapturedError(error, source, 'Could not complete the application update operation.')
  renderUpdateState()
}

async function ensureUpdateController(): Promise<UpdateController | undefined> {
  if (!info.updatesReady || lifecycle.signal.aborted) return undefined
  if (updateController) return updateController
  if (!updateControllerLoading) {
    updateControllerLoading = import('./update-controller')
      .then(async ({ UpdateController }) => {
        if (lifecycle.signal.aborted) return undefined
        const controller = new UpdateController({
          signal: lifecycle.signal,
          state: () => ({
            ready: info.updatesReady,
            checkOnLaunch: preferences.checkUpdatesOnLaunch,
            downloadAutomatically: preferences.downloadUpdatesAutomatically,
            inSettings: page === 'settings',
            canPrepareInstall: !closing && !quitting && !loadFailed && !hasEditor(),
            pendingSave,
            saveFailed: saveState === 'error',
          }),
          waitForRepositoryIdle: (signal) => repositoryShell.waitForUpdateInstallIdle(signal),
          flushPreferences: () => api.flushPreferences(),
          setInstallPreparing: setUpdateInstallPreparing,
          isExpectedPreparationBlock: (error) => error instanceof UpdatePreparationBlockedError,
          statusChanged: (status) => {
            updateState = status.state
            updateVersion = status.version
            updateProgress = status.progress
            updateDate = status.date
            updateNotes = status.notes
            if (preferences.ai.aoraEnabled) shellMascot?.render(mascotProps())
            if (status.state === 'downloading')
              controller.showProgress(root, t('正在下载', { progress: status.progress }))
            else renderUpdateState()
          },
          reportFailure: reportUpdateFailure,
        })
        updateController = controller
        try {
          await controller.start()
          return controller
        } catch (error) {
          controller.dispose()
          if (updateController === controller) updateController = undefined
          throw error
        }
      })
      .finally(() => {
        updateControllerLoading = undefined
      })
  }
  return updateControllerLoading
}

async function requestUpdateAction(action: 'check' | 'download' | 'install') {
  if (!info.updatesReady || lifecycle.signal.aborted) return
  try {
    const controller = await ensureUpdateController()
    await controller?.action(action)
  } catch (error) {
    reportUpdateFailure(error, 'update-' + action)
  }
}

/** An update check may fetch the package; installing always stays a user action. */
async function checkAndMaybeDownloadUpdate() {
  await requestUpdateAction('check')
}

/** Check at launch and on settings entry, with a shared five-minute native cooldown. */
function checkUpdatesAutomatically() {
  if (!info.updatesReady || lifecycle.signal.aborted) return
  void ensureUpdateController()
    .then((controller) => controller?.checkAutomatically())
    .catch((error) => reportUpdateFailure(error, 'update-automatic-check'))
}

async function downloadUpdate() {
  await requestUpdateAction('download')
}

async function installUpdate() {
  await requestUpdateAction('install')
}

function openFile(ticket?: string) {
  const { signal } = lifecycle
  if (!preferences.builtinTextEditor || signal.aborted) return
  void import('./features/editor/pick')
    .then(({ openSelectedFile }) =>
      openSelectedFile(() => preferences.builtinTextEditor, signal, ticket),
    )
    .catch((error) => repositoryShell.error(error))
}

let comparingText = false
async function openManualDiff() {
  if (!preferences.builtinTextEditor || comparingText || lifecycle.signal.aborted) return
  comparingText = true
  try {
    const { showManualDiff } = await import('./features/git/manual-diff-entry')
    if (preferences.builtinTextEditor && !lifecycle.signal.aborted)
      await showManualDiff(preferences.locale, lifecycle.signal)
  } catch (error) {
    repositoryShell.error(error)
  } finally {
    comparingText = false
  }
}

function handleMenuAction(action: string) {
  if (updateInstallPreparing) return
  if (action === 'shell:edit-file' || action === 'shell:manual-diff') {
    if (!preferences.builtinTextEditor) {
      settingsPage = 'general'
      void navigate('settings').then(async () => {
        await settingsLoading
        if (!lifecycle.signal.aborted && page === 'settings' && settingsPage === 'general')
          root.querySelector<HTMLButtonElement>('[data-switch="builtinTextEditor"]')?.focus()
      })
    } else if (action === 'shell:manual-diff') void openManualDiff()
    else openFile()
    return
  }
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
    navigate('settings', action !== 'shell:update')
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
  async () => {
    const route = routeFromHash(location.hash)
    const enteringSettings = route.page === 'settings' && page !== 'settings'
    if (route.page !== page || route.section !== settingsPage) {
      if (hasEditor() && !(await requestEditorClose())) {
        history.replaceState(null, '', `#/${page}${page === 'settings' ? '/' + settingsPage : ''}`)
        return
      }
      if (lifecycle.signal.aborted) return
      page = route.page === 'hosted' && !repositoryShell.hosted?.group ? 'welcome' : route.page
      settingsPage = route.section
      render()
    }
    if (enteringSettings) checkUpdatesAutomatically()
  },
  { signal: lifecycle.signal },
)
window.addEventListener('pagehide', disposeApplication, { signal: lifecycle.signal })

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
  refreshAiAvailability()
  syncDockRecentMenu(true)
  if (info.updatesReady) {
    // Register update ownership after the initial repository has mounted. This
    // keeps window status/install coordination available without blocking the
    // first usable Git view or starting a feed request before it is ready.
    void ensureUpdateController().catch((error) => reportUpdateFailure(error, 'update-runtime'))
  }
}
const resumeRendering = () => {
  if (!repositoryShell.isBusy && renderingDeferred) render()
}
window.addEventListener('git:busy', resumeRendering, { signal: lifecycle.signal })
window.addEventListener('gitgt:editor-closed', resumeRendering, { signal: lifecycle.signal })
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
    refreshAiAvailability()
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
async function registerWindowListener(subscribe: () => Promise<void>, ready?: () => void) {
  if (lifecycle.signal.aborted) return
  try {
    await subscribe()
  } catch (error) {
    if (lifecycle.signal.aborted) return
    recordCapturedError(error, 'shell-event-registration')
    failedListeners.push(() => registerWindowListener(subscribe, ready))
    renderStatus()
    return
  }
  if (!lifecycle.signal.aborted) ready?.()
}

async function registerShellEvents() {
  const { signal } = lifecycle
  void import('./internal-file-drag')
    .then(({ bindInternalDrag }) => {
      if (!signal.aborted) bindInternalDrag(signal)
    })
    .catch((error) => repositoryShell.error(error))
  const subscribe = windowEvents(signal, await currentWindowTarget())
  const listen = <T>(name: string, handler: EventCallback<T>, ready?: () => void) =>
    registerWindowListener(() => subscribe(name, handler), ready)
  await listen<Record<string, unknown>>('shell-preferences-changed', (event) => {
    void receiveSharedPreferences(event.payload).catch((error) => {
      recordCapturedError(error, 'shared-preferences-sync', 'Could not apply shared preferences.')
      menuFailed = true
      renderStatus()
    })
  })
  await listen<import('./features/hosted/model').Account>(
    'hosted-credential-changed',
    ({ payload }) => repositoryShell.hosted?.invalidateCredential(payload),
  )
  await listen<import('./features/hosted/api').HostedState>('hosted-changed', ({ payload }) =>
    repositoryShell.receiveHosted(payload),
  )
  if (signal.aborted) return
  repositoryShell.loadHosted()
  await listen<string | { error: unknown }>('shell-menu', ({ payload }) => {
    if (typeof payload === 'string') handleMenuAction(payload)
    else repositoryShell.error(payload.error)
  })
  root.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return
      if (event.target.closest('[data-edit-file]')) openFile()
      if (event.target.closest('[data-manual-compare]')) void openManualDiff()
    },
    { signal },
  )
  await listen<{ repository?: string; ticket?: string }>('shell-file-drop', ({ payload }) => {
    if (payload.repository) {
      const known = [...repositoryShell.state.tabs, ...repositoryShell.state.recent].find(
        (repo) => repo.root === payload.repository,
      )
      void repositoryShell.open(known ?? { root: payload.repository, groupId: 'default' })
    } else if (payload.ticket) openFile(payload.ticket)
  })
  await listen<string>(
    'shell-open-recent',
    (event) => {
      const candidate =
        repositoryShell.state.tabs.find((repo) => repo.root === event.payload) ??
        repositoryShell.state.recent.find((repo) => repo.root === event.payload)
      void repositoryShell.open(candidate ?? { root: event.payload, groupId: 'default' })
    },
    () => {
      dockRecentListenerReady = true
      syncDockRecentMenu(true)
    },
  )
  await listen<string>('shell-open-ai', async ({ payload }) => {
    if (!preferences.ai.enabled || !preferences.ai.statusBar) return
    const { discoverAgents, isAiAvailable } = await import('./features/ai/models')
    if (signal.aborted) return
    const available = await discoverAgents().catch(() => [])
    if (signal.aborted || !isAiAvailable(preferences.ai, available)) return
    const candidate =
      repositoryShell.state.tabs.find((repo) => repo.root === payload) ??
      repositoryShell.state.recent.find((repo) => repo.root === payload)
    await repositoryShell.open(candidate ?? { root: payload, groupId: 'default' })
    if (repositoryShell.activeRoot === payload && !lifecycle.signal.aborted) {
      const { openAi } = await import('./features/ai/entry')
      if (!signal.aborted && repositoryShell.activeRoot === payload) openAi(payload)
    }
  })
}
if (native) {
  void registerShellEvents().catch((error) => {
    if (lifecycle.signal.aborted) return
    recordCapturedError(error, 'shell-events')
    menuFailed = true
    renderStatus()
  })
  void registerWindowListener(async () => {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    if (lifecycle.signal.aborted) return
    const window = getCurrentWindow()
    const unlisten = await window.onCloseRequested(async (event) => {
      event.preventDefault()
      if (closing) return
      closing = true
      try {
        await pendingSave
        await repositoryShell.waitForIdle()
        await api.flushPreferences()
        if (!(await finishEditorSession())) {
          closing = false
          return
        }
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
    releaseOnAbort(lifecycle.signal, unlisten)
  })
}
export function disposeApplication(): void {
  if (lifecycle.signal.aborted) return
  clearTimeout(titleClick)
  clearTimeout(versionClick)
  clearTimeout(heartTimer)
  lifecycle.abort()
  failedListeners.length = 0
  shellMascot?.dispose()
  shellMascot = undefined
  mascotSlot = null
  repositoryShell.dispose()
  disposeSelects?.()
  dismissDialog?.()
  updateController?.dispose()
}
if (import.meta.hot) import.meta.hot.dispose(disposeApplication)
