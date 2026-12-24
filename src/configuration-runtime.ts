import { api, native } from './lib/api'
import { revealPreferences, openRepository } from './lib/settings-api'
import { revealErrorLog } from './lib/error-log-api'
import { settingsUrl } from './lib/config-transfer'

/** Runs on foreground activity only, never an idle backup poll or a hidden renderer. */
export function installConfigurationRuntime(
  signal: AbortSignal,
  root: HTMLElement,
  patch: (values: Record<string, unknown>) => Promise<unknown>,
) {
  let running = false
  const error = (value: unknown) => {
    window.dispatchEvent(
      new CustomEvent('gitgt:error', {
        detail: value instanceof Error ? value.message : String(value),
      }),
    )
  }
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
      const destination =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('[data-repository-link]')?.dataset.repositoryLink
          : undefined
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
  root.addEventListener(
    'click',
    (event) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('[data-view-error-log]')
          : null
      if (button && !button.disabled) void revealErrorLog().catch(error)
    },
    { signal },
  )
  root.addEventListener(
    'dblclick',
    (event) => {
      if (event.target instanceof Element && event.target.closest('[data-preferences-path]'))
        void revealPreferences().catch(error)
    },
    { signal },
  )
  window.addEventListener('focus', () => void backup(), { signal })
  document.addEventListener('visibilitychange', () => void backup(), { signal })
  void backup()
}
