import type { RepositoryView } from '../../../shared/repository-views'
import { create } from 'zustand'
import { api as shellApi } from '../../../lib/api'
import { applyLocale, isLocale } from '../i18n'
import preview from '../lib/gitPreviewLimits.json'
import { DEFAULT_PREFERENCES, normalizePreferences } from '../../../lib/settings'
import { normalizeSavedSearches, normalizeRecentSearches } from '../../../shared/saved-searches'
import { normalizeCommitTemplates } from '../lib/commitMessages'
import { useUi } from './ui'
import { recordCapturedError } from '../../../lib/error-log-api'
type GraphDensity = 'compact' | 'default' | 'comfortable'
type Settings = {
  ai: typeof DEFAULT_PREFERENCES.ai
  locale: typeof DEFAULT_PREFERENCES.locale
  gitLocale: string
  gitRepositoryViews: Record<string, RepositoryView>
  builtinTextEditor: boolean
  showFileEncoding: boolean
  editorSyntaxHighlight: boolean
  gitSyntaxHighlight: boolean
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
  gitRecentSearches: string[]
  sidebarVisible: boolean
  graphDensity: GraphDensity
  patch: (
    patch: Partial<Omit<Settings, 'patch'>>,
    options?: { notifyOnError: boolean },
  ) => Promise<boolean>
}
const defaults = {
  ai: DEFAULT_PREFERENCES.ai,
  locale: DEFAULT_PREFERENCES.locale,
  gitLocale: DEFAULT_PREFERENCES.gitLocale,
  gitRepositoryViews: DEFAULT_PREFERENCES.gitRepositoryViews,
  builtinTextEditor: DEFAULT_PREFERENCES.builtinTextEditor,
  showFileEncoding: DEFAULT_PREFERENCES.showFileEncoding,
  editorSyntaxHighlight: DEFAULT_PREFERENCES.editorSyntaxHighlight,
  gitSyntaxHighlight: DEFAULT_PREFERENCES.gitSyntaxHighlight,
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
  gitRecentSearches: DEFAULT_PREFERENCES.gitRecentSearches,
  sidebarVisible: true,
  graphDensity: 'default' as GraphDensity,
}
export function normalizeGraphDensity(value: unknown): GraphDensity {
  return value === 'compact' || value === 'comfortable' ? value : 'default'
}

function normalize(raw: Record<string, unknown>) {
  const shared = normalizePreferences(raw)
  return {
    ai: shared.ai,
    locale: shared.locale,
    gitLocale: shared.gitLocale,
    gitRepositoryViews: shared.gitRepositoryViews,
    builtinTextEditor: shared.builtinTextEditor,
    showFileEncoding: shared.showFileEncoding,
    editorSyntaxHighlight: shared.editorSyntaxHighlight,
    gitSyntaxHighlight: shared.gitSyntaxHighlight,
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
    lightweightMode: false,
    commitMessageTemplates: normalizeCommitTemplates(raw.commitMessageTemplates),
    gitSearchTemplates: normalizeSavedSearches(raw.gitSearchTemplates),
    gitRecentSearches: normalizeRecentSearches(raw.gitRecentSearches),
    sidebarVisible: true,
    graphDensity: normalizeGraphDensity(raw.graphDensity),
  }
}
export const useSettings = create<Settings>((set) => ({
  ...defaults,
  patch: (patch, options) => {
    set(patch)
    const persistent = { ...patch }
    delete persistent.sidebarVisible
    return shellApi
      .patchPreferences(persistent)
      .then((saved) => {
        receiveGitSettings(saved)
        return true
      })
      .catch((error) => {
        recordCapturedError(error, 'git-settings-operation')
        if (options?.notifyOnError !== false)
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
  const effective = resolveGitLocale(raw, locale)
  if (!active()) return effective
  useSettings.setState(normalize(raw))
  applyLocale(effective)
  return effective
}
export function receiveGitSettings(raw: Record<string, unknown>) {
  useSettings.setState(normalize(raw))
  applyLocale(resolveGitLocale(raw))
}

export function resolveGitLocale(
  raw: Record<string, unknown>,
  fallback = document.documentElement.lang,
) {
  return isLocale(raw.gitLocale)
    ? raw.gitLocale
    : isLocale(raw.locale)
      ? raw.locale
      : isLocale(fallback)
        ? fallback
        : 'en'
}
