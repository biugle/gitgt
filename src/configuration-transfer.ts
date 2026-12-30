import { api, native, type AppInfo } from './lib/api'
import type { Preferences } from './lib/settings'
import type { WorkspaceShell } from './workspace-shell'
import type { Key } from './i18n'
import { recordCapturedError } from './lib/error-log-api'

/** Owned by the lazy Settings view, with live shell state across renders. */
export function createConfigurationTransfer(host: {
  root: HTMLElement
  t: (key: Key) => string
  render: () => void
  repositoryShell: WorkspaceShell
  platform: AppInfo['platform']
  preferences: () => Preferences
  pendingSave: () => Promise<void>
  loadFailed: () => boolean
  save: (next: Preferences) => Promise<boolean>
}) {
  const { root, t, render, repositoryShell, platform } = host
  let configurationRenderer: typeof import('./configuration-dialog').configurationDialog | undefined
  let configurationUrl = ''
  let transferBusy = false
  const gitChoices = { exportGit: true, importGit: true }
  let importedDocument: unknown
  let importedActions: import('./lib/config-transfer').PortableActions | undefined
  let importedActionsRevision = ''
  let importedGitPreferences: Record<string, string> | undefined
  let importedPreferences: Preferences | null = null
  let resetRequested = false
  let dialogOrigin = '[data-import-file]'
  function syncControls() {
    for (const name of ['exportGit', 'importGit'] as const) {
      const input = root.querySelector<HTMLInputElement>(`[name=${name}]`)
      if (!input) continue
      input.checked = gitChoices[name]
      input.disabled = transferBusy
      input.onchange = () => {
        gitChoices[name] = input.checked
      }
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>(
      '#configuration-dialog button, [data-reset]',
    ))
      button.disabled = transferBusy
  }
  function bind() {
    syncControls()
    root.querySelector('[data-export]')?.addEventListener('click', () => {
      void exportSettings()
    })
    root.querySelector('[data-import-file]')?.addEventListener('click', () => {
      dialogOrigin = '[data-import-file]'
      void stageImport(() => api.importSettingsFile(t('配置文件')))
    })
    root
      .querySelector<HTMLFormElement>('[data-import-url]')
      ?.addEventListener('submit', (event) => {
        event.preventDefault()
        const value = root.querySelector<HTMLInputElement>('#settings-url')!.value
        configurationUrl = value
        dialogOrigin = '[data-import-url] button'
        void stageImport(() => api.readSettingsUrl(value))
      })
    root.querySelector('[data-reset]')?.addEventListener('click', async () => {
      if (transferBusy) return
      transferBusy = true
      try {
        configurationRenderer = (await import('./configuration-dialog')).configurationDialog
        dialogOrigin = '[data-reset]'
        resetRequested = true
      } catch (error) {
        repositoryShell.error(error)
      } finally {
        transferBusy = false
        render()
      }
    })
    root.querySelector('[data-dialog-cancel]')?.addEventListener('click', closeConfigurationDialog)
    root.querySelector('[data-dialog-apply]')?.addEventListener('click', async () => {
      if (transferBusy) return
      const wasReset = resetRequested
      const gitPreferences = root.querySelector<HTMLInputElement>('[name=importGit]')?.checked
        ? importedGitPreferences
        : undefined
      transferBusy = true
      syncControls()
      try {
        const { applyConfiguration } = await import('./configuration-apply')
        const skipped = await applyConfiguration({
          reset: wasReset,
          document: importedDocument,
          preferences: host.preferences(),
          workspace: repositoryShell.state,
          git: gitPreferences,
          actions: importedActions,
          revision: importedActionsRevision,
          actionsSaved: (revision) => {
            importedActionsRevision = revision
          },
          platform: platform,
          native,
          loadFailed: host.loadFailed(),
          save: host.save,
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
      } catch (error) {
        repositoryShell.error(error)
      } finally {
        transferBusy = false
        render()
        if (!importedPreferences && !resetRequested)
          root.querySelector<HTMLElement>(dialogOrigin)?.focus({ preventScroll: true })
      }
    })
  }
  function configurationDialog(): string {
    return (
      configurationRenderer?.(
        host.preferences().locale,
        importedPreferences,
        resetRequested,
        Boolean(importedGitPreferences && native),
      ) ?? ''
    )
  }
  function closeConfigurationDialog(event?: Event) {
    event?.preventDefault()
    if (transferBusy) return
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
        const staged = await prepareConfigurationImport(value, host.preferences(), platform, native)
        importedDocument = value
        importedPreferences = staged.preferences
        importedActions = staged.actions
        importedActionsRevision = staged.actionsRevision
        importedGitPreferences = staged.gitPreferences
        gitChoices.importGit = true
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
    const includeGit = native && root.querySelector<HTMLInputElement>('[name=exportGit]')?.checked
    transferBusy = true
    render()
    try {
      const [{ exportDocument, PORTABLE_ACTIONS_ADVANCED_VERSION }, actionApi] = await Promise.all([
        import('./lib/config-transfer'),
        import('./lib/action-environment-api'),
      ])
      const actions = native ? await actionApi.exportActions() : undefined
      const actionEnvironments = native ? await actionApi.exportActionEnvironments() : undefined
      await host.pendingSave().catch(() => {})
      await api.flushPreferences()
      if (
        await api.exportSettings(
          exportDocument(
            await api.loadPreferences(),
            includeGit ? await api.exportGitPreferences() : undefined,
            actions
              ? {
                  platform: platform,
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

  return {
    bind,
    dialog: configurationDialog,
    close: closeConfigurationDialog,
    get busy() {
      return transferBusy
    },
    get url() {
      return configurationUrl
    },
  }
}
