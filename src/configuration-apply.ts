import { api } from './lib/api'
import {
  applyStagedActionEnvironmentImport,
  exportActions,
  importActions,
} from './lib/action-environment-api'
import { DEFAULT_PREFERENCES, type Preferences } from './lib/settings'
import {
  mergeImportedPreferences,
  PORTABLE_ACTIONS_ADVANCED_VERSION,
  type PortableActions,
} from './lib/config-transfer'
import type { Workspace } from './lib/workspace'
/** Loaded only for a confirmed transfer; persistence stays atomic per owning file. */
export async function applyConfiguration(host: {
  reset: boolean
  document: unknown
  preferences: Preferences
  workspace: Workspace
  git?: Record<string, string>
  actions?: PortableActions
  revision: string
  actionsSaved: (revision: string) => void
  platform: string
  native: boolean
  loadFailed: boolean
  save: (next: Preferences) => Promise<boolean>
  saveError: string
}) {
  let next = host.reset
    ? { ...DEFAULT_PREFERENCES, workspace: host.workspace }
    : mergeImportedPreferences(
        host.document,
        host.loadFailed ? host.preferences : await api.loadPreferences(),
      )
  if (host.git) await api.importGitPreferences(host.git)
  const skipped = Boolean(host.actions && host.actions.platform !== host.platform)
  if (host.actions && host.native) {
    const incoming = host.actions
    const current = skipped ? await exportActions() : undefined
    if (!skipped || current) {
      const importedById = new Map(incoming.actions.map((action) => [action.id, action]))
      const importsAdvancedSettings =
        incoming.advancedSettingsVersion === PORTABLE_ACTIONS_ADVANCED_VERSION
      const actions = current
        ? current.actions.map((action) => {
            const imported = importedById.get(action.id)
            if (!imported) return action
            return importsAdvancedSettings
              ? { ...action, showOutput: imported.showOutput, trigger: imported.trigger }
              : {
                  ...action,
                  ...(imported.showOutput !== undefined ? { showOutput: imported.showOutput } : {}),
                  ...(imported.trigger ? { trigger: imported.trigger } : {}),
                }
          })
        : incoming.actions
      const showOutput = incoming.showOutput ?? current?.showOutput ?? false
      const revision = current?.revision ?? host.revision
      host.actionsSaved((await importActions(actions, showOutput, revision)).revision)
      window.dispatchEvent(new CustomEvent('gitgt:actions-changed'))
    }
  }
  await applyStagedActionEnvironmentImport(host.document, host.native && !host.reset)
  if (host.native && !host.reset)
    next = {
      ...next,
      workspace: await api.mergeWorkspace(host.workspace, next.workspace as Workspace),
    }
  if (!(await host.save(next))) throw new Error(host.saveError)
  return skipped
}
