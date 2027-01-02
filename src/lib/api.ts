import { productName, productStorageNamespace, productVersion } from './product'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { trackNativeOperation } from './native-operations'
import type { Workspace } from './workspace'
import { preferences as productPreferences } from '../../app.config.json'
import { normalizePreferences, type Preferences } from './settings'
const MAX_SETTINGS_BYTES = productPreferences.maxBytes

export const native = isTauri()
export function nativeCall<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!native)
    return Promise.reject(new Error('Native Git operations require the desktop application'))
  return trackNativeOperation(invoke<T>(command, args))
}
const PREFERENCES_KEY = `${productStorageNamespace}.preferences`
export type AppInfo = {
  name: string
  version: string
  platform: string
  architecture: string
  debug: boolean
  updatesReady: boolean
  preferencesPath?: string
}
export type UpdateState =
  | 'idle'
  | 'checking'
  | 'current'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error'
export type UpdateStatus = {
  state: UpdateState
  version: string
  progress: string
  date: string
  notes: string
}
export type UpdateStatusEvent = Omit<UpdateStatus, 'notes'> & { notes?: string }
export type UpdateCoordinatorSnapshot = {
  isOwner: boolean
  owner: string | null
  status: UpdateStatus
}
export type UpdateActionDecision = 'execute' | 'routed' | 'skipped'
export type NativeMenuLabels = Record<
  | 'about'
  | 'quit'
  | 'input'
  | 'window'
  | 'hide'
  | 'hide_others'
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'select_all'
  | 'minimize'
  | 'fullscreen'
  | 'close',
  string
> &
  Record<string, string>
export const api = {
  backupPreferences: (): Promise<boolean> => nativeCall('backup_preferences'),
  memoryUsage: (): Promise<number> => nativeCall('app_memory_usage'),
  defaultCloneDirectory: (): Promise<string> => nativeCall('default_clone_directory'),
  removeRepository: (
    root: string,
    deleteFiles: boolean,
  ): Promise<import('./workspace').Workspace> =>
    nativeCall('shell_remove_repository', { root, deleteFiles }),
  syncTabs: (roots: string[]): Promise<void> => nativeCall('shell_sync_tabs', { roots }),
  mergeWorkspace: (before: Workspace, after: Workspace): Promise<Workspace> =>
    nativeCall('shell_merge_workspace', { before, after }),
  moveRepository: (root: string, groupId: string, beforeRoot?: string): Promise<Workspace> =>
    nativeCall('shell_move_repository', { root, groupId, beforeRoot }),
  chooseDirectory: (): Promise<string | null> => nativeCall('git_choose_directory'),
  exportGitPreferences: (): Promise<Record<string, string>> => nativeCall('git_export_preferences'),
  importGitPreferences: (preferences: Record<string, string>): Promise<void> =>
    nativeCall('git_import_preferences', { preferences }),
  newBlankWindow: (): Promise<void> => nativeCall('shell_new_window'),
  hideApplication: (): Promise<void> => nativeCall('shell_hide_application'),
  paste: (): Promise<void> => nativeCall('shell_paste'),
  quitApplication: (): Promise<void> => nativeCall('shell_quit_application'),
  syncDockRecentProjects: (
    activeProject: { name: string; root: string } | null,
    openedLabel: string,
    recentLabel: string,
    newWindowLabel: string,
    fullscreenLabel: string,
    restartLabel: string,
    emptyLabel: string,
    fileToolLabels: Record<string, string>,
    menuBarLabels?: Record<string, string>,
  ): Promise<void> =>
    nativeCall('sync_dock_recent_projects', {
      activeRoot: activeProject?.root ?? null,
      activeName: activeProject?.name ?? null,
      openedLabel,
      recentLabel,
      newWindowLabel,
      fullscreenLabel,
      restartLabel,
      emptyLabel,
      fileToolLabels,
      menuBarLabels,
    }),
  newRepositoryWindow: (root: string): Promise<void> => nativeCall('shell_new_window', { root }),
  newGroupWindow: (groupId: string): Promise<void> => nativeCall('shell_new_window', { groupId }),
  patchPreferences: (patch: Record<string, unknown>): Promise<Preferences> => {
    const transaction = preferenceWrites
      .catch(() => {})
      .then(async () => {
        if (native) return normalizePreferences(await nativeCall('patch_preferences', { patch }))
        const merged = normalizePreferences({ ...(await api.loadPreferences()), ...patch })
        if (new TextEncoder().encode(JSON.stringify(merged)).length > MAX_SETTINGS_BYTES)
          throw new Error('Preferences exceed the size limit')
        localStorage.setItem(PREFERENCES_KEY, JSON.stringify(merged))
        return merged
      })
    preferenceWrites = transaction
    return transaction
  },
  flushPreferences: (): Promise<unknown> => preferenceWrites,
  info: (): Promise<AppInfo> =>
    native
      ? nativeCall('app_info')
      : Promise.resolve({
          name: productName,
          version: productVersion,
          platform: 'web',
          architecture: '',
          debug: import.meta.env.DEV,
          updatesReady: false,
        }),
  loadPreferences: async (): Promise<Preferences> => {
    if (native) return normalizePreferences(await nativeCall('load_preferences'))
    try {
      return normalizePreferences(JSON.parse(localStorage.getItem(PREFERENCES_KEY) || '{}'))
    } catch {
      return normalizePreferences({})
    }
  },
  savePreferences: (preferences: Preferences): Promise<void> => {
    const transaction = preferenceWrites
      .catch(() => {})
      .then(async () => {
        if (native) await nativeCall('save_preferences', { preferences })
        else localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences))
      })
    preferenceWrites = transaction
    return transaction
  },
  restart: (): Promise<boolean> => nativeCall('restart_app'),
  syncNativeMenu: (
    labels: NativeMenuLabels,
    gitEnabled = false,
    enabled: Record<string, boolean> = {},
  ): Promise<void> =>
    native ? nativeCall('sync_native_menu', { labels, gitEnabled, enabled }) : Promise.resolve(),
  importSettingsFile: (title: string): Promise<unknown | null> =>
    native
      ? nativeCall('import_settings_file', { title })
      : import('./browser-settings-file').then((module) => module.pickBrowserFile()),
  exportSettings: async (document: Record<string, unknown>, title: string): Promise<boolean> => {
    const json = JSON.stringify(document, null, 2)
    if (new TextEncoder().encode(json).length > MAX_SETTINGS_BYTES)
      throw new Error('Settings file is too large')
    if (native) return nativeCall('export_settings_file', { document, title })
    return (await import('./browser-settings-file')).exportBrowserSettings(json)
  },
  readSettingsUrl: async (value: string): Promise<unknown> => {
    const { settingsUrl, readJson } = await import('./config-transfer')
    const url = settingsUrl(value)
    if (native) return nativeCall('import_settings_url', { url })
    const { withTimeout } = await import('../shared/http')
    return withTimeout(async (signal) =>
      readJson(await fetch(url, { signal, credentials: 'omit' })),
    )
  },
}
let preferenceWrites: Promise<unknown> = Promise.resolve()
