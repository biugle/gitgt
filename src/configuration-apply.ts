import { api } from './lib/api'
import {
  applyStagedActionEnvironmentImport,
  exportActions,
  importActions,
} from './lib/action-environment-api'
import { DEFAULT_PREFERENCES, type Preferences } from './lib/settings'
import { mergeImportedPreferences, type PortableActions } from './lib/config-transfer'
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
    const current =
      skipped && host.actions.showOutput !== undefined ? await exportActions() : undefined
    if (!skipped || current) {
      const actions = current?.actions ?? host.actions.actions
      const showOutput = host.actions.showOutput ?? current?.showOutput ?? false
      const revision = current?.revision ?? host.revision
      host.actionsSaved((await importActions(actions, showOutput, revision)).revision)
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
