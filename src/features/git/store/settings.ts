import type { RepositoryView } from '../../../shared/repository-views'
import { create } from 'zustand'
import { api as shellApi } from '../../../lib/api'
import { applyLocale, isLocale } from '../i18n'
import preview from '../lib/gitPreviewLimits.json'
import { DEFAULT_PREFERENCES, normalizePreferences } from '../../../lib/settings'
import { normalizeSavedSearches } from '../../../shared/saved-searches'
import { normalizeCommitTemplates } from '../lib/commitMessages'
import { useUi } from './ui'
export type GraphDensity = 'compact' | 'default' | 'comfortable'
type Settings = {
  gitRepositoryViews: Record<string, RepositoryView>
  gitAutoRefresh: boolean
  gitRefreshIntervalSeconds: number
  gitImagePreviewBytes: number
  defaultCloneDirectory: string
  fontSize: number
  gitDiffPreviewBytes: number
  gitDiffPreviewLines: number
  lightweightMode: boolean
  commitMessageTemplates: string[]
  gitSearchTemplates: string[]
  sidebarVisible: boolean
  graphDensity: GraphDensity
  patch: (patch: Partial<Omit<Settings, 'patch'>>) => Promise<boolean>
}
const defaults = {
  gitRepositoryViews: DEFAULT_PREFERENCES.gitRepositoryViews,
  gitAutoRefresh: DEFAULT_PREFERENCES.gitAutoRefresh,
  gitRefreshIntervalSeconds: DEFAULT_PREFERENCES.gitRefreshIntervalSeconds,
  gitImagePreviewBytes: DEFAULT_PREFERENCES.gitImagePreviewBytes,
  defaultCloneDirectory: DEFAULT_PREFERENCES.defaultCloneDirectory,
  fontSize: DEFAULT_PREFERENCES.fontSize,
  gitDiffPreviewBytes: preview.defaults.bytes,
  gitDiffPreviewLines: preview.defaults.lines,
  lightweightMode: false,
  commitMessageTemplates: [] as string[],
  gitSearchTemplates: DEFAULT_PREFERENCES.gitSearchTemplates,
  sidebarVisible: true,
  graphDensity: 'default' as GraphDensity,
}
function normalize(raw: Record<string, unknown>) {
  const shared = normalizePreferences(raw)
  return {
    gitRepositoryViews: shared.gitRepositoryViews,
    gitAutoRefresh: shared.gitAutoRefresh,
    gitRefreshIntervalSeconds: shared.gitRefreshIntervalSeconds,
    gitImagePreviewBytes: shared.gitImagePreviewBytes,
    defaultCloneDirectory: shared.defaultCloneDirectory,
    fontSize: shared.fontSize,
    gitDiffPreviewBytes:
      typeof raw.gitDiffPreviewBytes === 'number'
        ? Math.max(preview.bytes.min, Math.min(preview.bytes.max, raw.gitDiffPreviewBytes))
        : defaults.gitDiffPreviewBytes,
    gitDiffPreviewLines:
      typeof raw.gitDiffPreviewLines === 'number'
        ? Math.max(preview.lines.min, Math.min(preview.lines.max, raw.gitDiffPreviewLines))
        : defaults.gitDiffPreviewLines,
    lightweightMode: typeof raw.lightweightMode === 'boolean' ? raw.lightweightMode : false,
    commitMessageTemplates: normalizeCommitTemplates(raw.commitMessageTemplates),
    gitSearchTemplates: normalizeSavedSearches(raw.gitSearchTemplates),
    sidebarVisible: true,
    graphDensity: ['compact', 'default', 'comfortable'].includes(String(raw.graphDensity))
      ? (raw.graphDensity as GraphDensity)
      : ('default' as GraphDensity),
  }
}
export const useSettings = create<Settings>((set) => ({
  ...defaults,
  patch: (patch) => {
    set(patch)
    const persistent = { ...patch }
    delete persistent.sidebarVisible
    return shellApi
      .patchPreferences(persistent)
      .then(() => true)
      .catch((error) => {
        useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
        return false
      })
  },
}))
export async function loadGitSettings(
  locale = document.documentElement.lang,
  active: () => boolean = () => true,
) {
  const raw = await shellApi.loadPreferences()
  const effective = isLocale(locale) ? locale : 'en'
  if (!active()) return effective
  useSettings.setState(normalize(raw))
  applyLocale(effective)
  return effective
}
export function receiveGitSettings(raw: Record<string, unknown>) {
  useSettings.setState(normalize(raw))
  applyLocale(
    isLocale(raw.locale)
      ? raw.locale
      : isLocale(document.documentElement.lang)
        ? document.documentElement.lang
        : 'en',
  )
}
