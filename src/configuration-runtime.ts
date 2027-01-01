import { api, native } from './lib/api'
import { revealPreferences, openRepository } from './lib/settings-api'
import { revealErrorLog } from './lib/error-log-api'
import { settingsUrl } from './lib/config-transfer'
import { isCompositionKey } from './shared/keyboard'

function error(value: unknown) {
  window.dispatchEvent(
    new CustomEvent('gitgt:error', {
      detail: value instanceof Error ? value.message : String(value),
    }),
  )
}

/** Bind to the About DOM even when preference loading failed and backups are unavailable. */
export function bindAboutFiles(root: HTMLElement, signal?: AbortSignal) {
  if (!native) return
  const path = root.querySelector<HTMLElement>('[data-preferences-path]')
  const log = root.querySelector<HTMLButtonElement>('[data-view-error-log]')
  if (!path || !log) return
  const editing = path.hasAttribute('data-use-editor')
  const open = async (scope: 'preferences' | 'error-log') => {
    if (signal?.aborted) return
    if (!editing) return scope === 'preferences' ? revealPreferences() : revealErrorLog()
    const { editConfigFile } = await import('./features/editor/config-entry')
    if (!signal?.aborted && root.contains(path)) await editConfigFile(scope, null)
  }
  log.addEventListener('click', (event) => {
    if (event.detail <= 1 && !log.disabled) void open('error-log').catch(error)
  })
  const activate = () => void open('preferences').catch(error)
  path.addEventListener('click', (event) => {
    // Assistive activation reports zero clicks. Keep drag-to-copy on the full path.
    if (event.detail === 0) return activate()
    if (!editing || event.detail !== 1) return
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed && path.contains(selection.anchorNode)) return
    activate()
  })
  if (!editing) path.addEventListener('dblclick', activate)
  path.addEventListener('keydown', (event) => {
    if (
      (event.key !== 'Enter' && event.key !== ' ') ||
      event.defaultPrevented ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      isCompositionKey(event)
    )
      return
    event.preventDefault()
    if (!event.repeat) activate()
  })
}

/** Runs on foreground activity only, never an idle backup poll or a hidden renderer. */
export function installConfigurationRuntime(
  signal: AbortSignal,
  root: HTMLElement,
  patch: (values: Record<string, unknown>) => Promise<unknown>,
) {
  let running = false
  const backup = async () => {
    if (!native || signal.aborted || running || document.visibilityState !== 'visible') return
    running = true
    try {
      await api.backupPreferences()
    } catch (value) {
      if (!signal.aborted) error(value)
    } finally {
      running = false
    }
  }
  const choose = async (enable: boolean) => {
    if (!native || running) return
    running = true
    try {
      const folder = await api.chooseDirectory()
      if (folder && !signal.aborted)
        await api.patchPreferences({
          configBackupFolder: folder,
          configBackupEnabled: enable,
          configBackupLastAt: 0,
        })
    } catch (value) {
      error(value)
    } finally {
      running = false
    }
    await backup()
  }
  root.addEventListener(
    'input',
    (event) => {
      const input = event.target
      if (!(input instanceof HTMLInputElement) || input.id !== 'settings-url') return
      let valid = false
      try {
        settingsUrl(input.value)
        valid = input.checkValidity()
      } catch {
        /* Unsupported URLs stay disabled. */
      }
      const button = input.closest('form')?.querySelector<HTMLButtonElement>('[data-url-submit]')
      if (button) button.disabled = !valid
    },
    { signal },
  )
  root.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return
      const destination =
        event.target.closest<HTMLElement>('[data-repository-link]')?.dataset.repositoryLink
      if (
        native &&
        (destination === 'project' || destination === 'issues' || destination === 'aora')
      ) {
        event.preventDefault()
        void openRepository(destination).catch(error)
      }
    },
    { signal },
  )
  root.addEventListener(
    'click',
    (event) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('[data-preference-choice]')
          : null
      if (!button || button.disabled) return
      const key = button.dataset.preferenceChoice!,
        value = button.dataset.value!
      void patch({ [key]: value })
        .then(() =>
          root
            .querySelector<HTMLButtonElement>(
              `[data-preference-choice="${key}"][data-value="${value}"]`,
            )
            ?.focus({ preventScroll: true }),
        )
        .catch(error)
    },
    { signal },
  )
  root.addEventListener(
    'click',
    (event) => {
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('[data-backup-folder],[data-backup-toggle]')
          : null
      if (!target || running || target.hasAttribute('disabled')) return
      if (target.hasAttribute('data-backup-folder'))
        void api
          .loadPreferences()
          .then((p) => choose(p.configBackupEnabled))
          .catch(error)
      else if (target.getAttribute('aria-checked') !== 'true') void choose(true)
      else void api.patchPreferences({ configBackupEnabled: false }).catch(error)
    },
    { signal },
  )
  window.addEventListener('focus', () => void backup(), { signal })
  document.addEventListener('visibilitychange', () => void backup(), { signal })
  void backup()
}
