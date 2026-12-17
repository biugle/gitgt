import { exportActions, stageActionEnvironmentImport } from './lib/action-environment-api'
import type { Preferences } from './lib/settings'

export async function prepareConfigurationImport(
  document: unknown,
  current: Preferences,
  platform: string,
  native: boolean,
) {
  const {
    mergeImportedPreferences,
    importGitPreferences,
    importActions,
    importActionEnvironments,
  } = await import('./lib/config-transfer')
  const actions = importActions(document)
  const actionEnvironments = importActionEnvironments(document)
  const actionsRevision =
    actions?.platform === platform && native ? (await exportActions()).revision : ''
  await stageActionEnvironmentImport(document, actionEnvironments, native)
  return {
    preferences: mergeImportedPreferences(document, current),
    actions,
    actionsRevision,
    gitPreferences: importGitPreferences(document),
  }
}
