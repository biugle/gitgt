import { normalizeRepositoryViews, type RepositoryView } from '../shared/repository-views'
import { appearance as productAppearance } from '../../app.config.json'
import { normalizeSavedSearches, normalizeRecentSearches } from '../shared/saved-searches'
import { normalizeLocale, type Locale } from '../shared/locale'
import { normalizeThemeSlot, type AppearanceMode } from '../theme/palettes'
import { DEFAULT_AI, normalizeAi, type AiPreferences } from '../features/ai/preferences'
export type { Locale }
export type Theme = 'system' | 'light' | 'dark'
export type Preferences = {
  schemaVersion: number
  theme: Theme
  appearance: AppearanceMode
  themeLight: string
  themeDark: string
  locale: Locale
  gitLocale: string
  dateFormat: string
  reduceMotion: boolean
  menuBarEnabled: boolean
  menuBarIcon: string
  ai: AiPreferences
  checkUpdatesOnLaunch: boolean
  downloadUpdatesAutomatically: boolean
  lastUpdateCheckAt: number
  fontFamily: string
  customFont: string
  fontSize: number
  fontWeight: number
  fontItalic: boolean
  uiFontSize: number
  uiFontWeight: number
  uiFontItalic: boolean
  ligatures: boolean
  density: 'comfortable' | 'compact'
  gitSearchTemplates: string[]
  gitRecentSearches: string[]
  gitRepositoryViews: Record<string, RepositoryView>
  builtinTextEditor: boolean
  showFileEncoding: boolean
  editorSyntaxHighlight: boolean
  gitSyntaxHighlight: boolean
  gitAutoRefresh: boolean
  gitRefreshIntervalSeconds: number
  gitImagePreviewBytes: number
  defaultCloneDirectory: string
  configBackupEnabled: boolean
  configBackupFolder: string
  configBackupInterval: 'daily' | 'threeDays' | 'weekly' | 'monthly'
  configBackupMode: 'dated' | 'overwrite'
  configBackupLastAt: number
  [key: string]: unknown
}
export const DEFAULT_PREFERENCES: Preferences = {
  schemaVersion: 2,
  theme: 'system',
  appearance: 'system',
  themeLight: 'default-light',
  themeDark: 'dark-modern',
  locale: normalizeLocale(undefined),
  gitLocale: 'system',
  dateFormat: 'iso',
  reduceMotion: false,
  menuBarEnabled: false,
  menuBarIcon: 'logo',
  ai: DEFAULT_AI,
  checkUpdatesOnLaunch: true,
  downloadUpdatesAutomatically: true,
  lastUpdateCheckAt: 0,
  fontFamily: productAppearance.defaultFontFamily,
  customFont: '',
  fontSize: productAppearance.defaultFontSize,
  fontWeight: 400,
  fontItalic: false,
  uiFontSize: productAppearance.defaultUiFontSize,
  uiFontWeight: 400,
  uiFontItalic: false,
  ligatures: false,
  density: 'comfortable',
  gitRepositoryViews: {},
  builtinTextEditor: false,
  showFileEncoding: true,
  editorSyntaxHighlight: true,
  gitSyntaxHighlight: false,
  gitAutoRefresh: true,
  gitRefreshIntervalSeconds: 180,
  gitImagePreviewBytes: 2 * 1024 * 1024,
  defaultCloneDirectory: '',
  configBackupEnabled: false,
  configBackupFolder: '',
  configBackupInterval: 'weekly',
  configBackupMode: 'dated',
  configBackupLastAt: 0,
  gitSearchTemplates: [],
  gitRecentSearches: [],
}
export function normalizePreferences(value: unknown): Preferences {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const appearance =
    typeof raw.appearance === 'string' && ['system', 'light', 'dark'].includes(raw.appearance)
      ? (raw.appearance as AppearanceMode)
      : typeof raw.theme === 'string' && ['system', 'light', 'dark'].includes(raw.theme)
        ? (raw.theme as AppearanceMode)
        : DEFAULT_PREFERENCES.appearance
  const legacy = typeof raw.schemaVersion === 'number' && raw.schemaVersion < 2
  const validUiSize = (value: unknown): value is number =>
    typeof value === 'number' && productAppearance.uiFontSizes.includes(value)
  const weight = (value: unknown) =>
    typeof value === 'number' && productAppearance.fontWeights.includes(value) ? value : 400
  return {
    ...raw,
    ai: normalizeAi(raw.ai),
    configBackupEnabled: raw.configBackupEnabled === true,
    configBackupFolder:
      typeof raw.configBackupFolder === 'string' &&
      raw.configBackupFolder.length <= 4096 &&
      !/[\x00-\x1f]/.test(raw.configBackupFolder)
        ? raw.configBackupFolder
        : '',
    configBackupInterval: ['daily', 'threeDays', 'weekly', 'monthly'].includes(
      String(raw.configBackupInterval),
    )
      ? (raw.configBackupInterval as Preferences['configBackupInterval'])
      : 'weekly',
    configBackupMode: raw.configBackupMode === 'overwrite' ? 'overwrite' : 'dated',
    configBackupLastAt:
      typeof raw.configBackupLastAt === 'number' &&
      Number.isSafeInteger(raw.configBackupLastAt) &&
      raw.configBackupLastAt >= 0
        ? raw.configBackupLastAt
        : 0,
    gitRepositoryViews: normalizeRepositoryViews(raw.gitRepositoryViews),
    builtinTextEditor: raw.builtinTextEditor === true,
    showFileEncoding: raw.showFileEncoding !== false,
    editorSyntaxHighlight:
      typeof raw.editorSyntaxHighlight === 'boolean'
        ? raw.editorSyntaxHighlight
        : DEFAULT_PREFERENCES.editorSyntaxHighlight,
    gitSyntaxHighlight:
      typeof raw.gitSyntaxHighlight === 'boolean'
        ? raw.gitSyntaxHighlight
        : DEFAULT_PREFERENCES.gitSyntaxHighlight,
    gitAutoRefresh:
      typeof raw.gitAutoRefresh === 'boolean'
        ? raw.gitAutoRefresh
        : DEFAULT_PREFERENCES.gitAutoRefresh,
    gitRefreshIntervalSeconds:
      typeof raw.gitRefreshIntervalSeconds === 'number' &&
      Number.isFinite(raw.gitRefreshIntervalSeconds)
        ? Math.max(5, Math.min(3600, Math.round(raw.gitRefreshIntervalSeconds)))
        : DEFAULT_PREFERENCES.gitRefreshIntervalSeconds,
    gitImagePreviewBytes:
      typeof raw.gitImagePreviewBytes === 'number' && Number.isFinite(raw.gitImagePreviewBytes)
        ? Math.max(1024, Math.min(8 * 1024 * 1024, Math.round(raw.gitImagePreviewBytes)))
        : DEFAULT_PREFERENCES.gitImagePreviewBytes,
    defaultCloneDirectory:
      typeof raw.defaultCloneDirectory === 'string' &&
      raw.defaultCloneDirectory.length <= 4096 &&
      !/[\x00-\x1f]/.test(raw.defaultCloneDirectory)
        ? raw.defaultCloneDirectory
        : '',
    gitSearchTemplates: normalizeSavedSearches(raw.gitSearchTemplates),
    gitRecentSearches: normalizeRecentSearches(raw.gitRecentSearches),
    schemaVersion:
      typeof raw.schemaVersion === 'number' &&
      Number.isSafeInteger(raw.schemaVersion) &&
      raw.schemaVersion > DEFAULT_PREFERENCES.schemaVersion
        ? raw.schemaVersion
        : DEFAULT_PREFERENCES.schemaVersion,
    theme: appearance,
    appearance,
    themeLight: normalizeThemeSlot(raw.themeLight, 'light'),
    themeDark: normalizeThemeSlot(raw.themeDark, 'dark'),
    locale: normalizeLocale(raw.locale),
    gitLocale: typeof raw.gitLocale === 'string' ? raw.gitLocale : 'system',
    dateFormat:
      typeof raw.dateFormat === 'string' ? raw.dateFormat : DEFAULT_PREFERENCES.dateFormat,
    reduceMotion:
      typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : DEFAULT_PREFERENCES.reduceMotion,
    menuBarEnabled: raw.menuBarEnabled === true,
    menuBarIcon:
      typeof raw.menuBarIcon === 'string' && /^[a-z0-9-]{1,32}$/.test(raw.menuBarIcon)
        ? raw.menuBarIcon
        : DEFAULT_PREFERENCES.menuBarIcon,
    checkUpdatesOnLaunch:
      typeof raw.checkUpdatesOnLaunch === 'boolean'
        ? raw.checkUpdatesOnLaunch
        : DEFAULT_PREFERENCES.checkUpdatesOnLaunch,
    downloadUpdatesAutomatically:
      typeof raw.downloadUpdatesAutomatically === 'boolean'
        ? raw.downloadUpdatesAutomatically
        : DEFAULT_PREFERENCES.downloadUpdatesAutomatically,
    lastUpdateCheckAt:
      typeof raw.lastUpdateCheckAt === 'number' &&
      Number.isSafeInteger(raw.lastUpdateCheckAt) &&
      raw.lastUpdateCheckAt >= 0 &&
      Number.isFinite(new Date(raw.lastUpdateCheckAt).getTime())
        ? raw.lastUpdateCheckAt
        : DEFAULT_PREFERENCES.lastUpdateCheckAt,
    fontFamily:
      raw.fontFamily === 'custom' ||
      productAppearance.fontFamilies.some((font) => font.id === raw.fontFamily)
        ? String(raw.fontFamily)
        : DEFAULT_PREFERENCES.fontFamily,
    customFont:
      typeof raw.customFont === 'string' &&
      raw.customFont.length <= 100 &&
      !/[\x00-\x1f<>"'{};]/.test(raw.customFont)
        ? raw.customFont.trim()
        : DEFAULT_PREFERENCES.customFont,
    fontSize:
      typeof raw.fontSize === 'number' && productAppearance.fontSizes.includes(raw.fontSize)
        ? raw.fontSize
        : DEFAULT_PREFERENCES.fontSize,
    fontWeight:
      typeof raw.fontWeight === 'number' && productAppearance.fontWeights.includes(raw.fontWeight)
        ? raw.fontWeight
        : DEFAULT_PREFERENCES.fontWeight,
    fontItalic:
      typeof raw.fontItalic === 'boolean' ? raw.fontItalic : DEFAULT_PREFERENCES.fontItalic,
    uiFontSize: validUiSize(raw.uiFontSize)
      ? raw.uiFontSize
      : legacy && validUiSize(raw.fontSize)
        ? raw.fontSize
        : DEFAULT_PREFERENCES.uiFontSize,
    uiFontWeight:
      typeof raw.uiFontWeight === 'number'
        ? weight(raw.uiFontWeight)
        : legacy
          ? weight(raw.fontWeight)
          : DEFAULT_PREFERENCES.uiFontWeight,
    uiFontItalic:
      typeof raw.uiFontItalic === 'boolean'
        ? raw.uiFontItalic
        : legacy && typeof raw.fontItalic === 'boolean'
          ? raw.fontItalic
          : DEFAULT_PREFERENCES.uiFontItalic,
    ligatures: typeof raw.ligatures === 'boolean' ? raw.ligatures : DEFAULT_PREFERENCES.ligatures,
    density:
      raw.density === 'compact' || raw.density === 'comfortable'
        ? raw.density
        : DEFAULT_PREFERENCES.density,
  }
}
export { escapeHtml } from '../shared/html'
