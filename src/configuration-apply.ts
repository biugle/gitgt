import { api } from './lib/api'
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
  if (host.actions && !skipped && host.native)
    host.actionsSaved((await api.importActions(host.actions.actions, host.revision)).revision)
  if (host.native && !host.reset)
    next = {
      ...next,
      workspace: await api.mergeWorkspace(host.workspace, next.workspace as Workspace),
    }
  if (!(await host.save(next))) throw new Error(host.saveError)
  return skipped
}
