import registry from './registry.json'
import defaultLight from './palettes/default-light.json'
import darkModern from './palettes/dark-modern.json'
import { graphLanePaletteCssVars } from './graphPalette'

export type AppearanceMode = 'system' | 'light' | 'dark'
export type ThemeSide = 'light' | 'dark'
type UiColors = typeof defaultLight.ui
export type Palette = {
  id: string
  label: string
  group: string
  dark: boolean
  swatches: string[]
  ui: UiColors
}
export const THEME_GROUPS = registry.groups
export const THEME_OPTIONS = registry.palettes
const DEFAULT_THEME = 'default-light'
const DEFAULT_DARK_THEME = 'dark-modern'
const cache = new Map<string, Palette>([
  [defaultLight.id, defaultLight],
  [darkModern.id, darkModern],
])
const imports = import.meta.glob<{ default: Palette }>([
  './palettes/*.json',
  '!./palettes/default-light.json',
  '!./palettes/dark-modern.json',
])
const pending = new Map<string, Promise<Palette>>()
export function normalizeThemeSlot(value: unknown, side: ThemeSide): string {
  const fallback = side === 'light' ? DEFAULT_THEME : DEFAULT_DARK_THEME
  if (value === 'tide') value = DEFAULT_THEME // Preserve saved pre-rename palette choices.
  if (typeof value !== 'string' || !value || value.length > 100) return fallback
  const known = THEME_OPTIONS.find((p) => p.id === value)
  return known && known.dark !== (side === 'dark') ? fallback : value
}
export function selectedTheme(
  preferences: { appearance: AppearanceMode; themeLight: string; themeDark: string },
  systemDark: boolean,
): string {
  const side =
    preferences.appearance === 'system' ? (systemDark ? 'dark' : 'light') : preferences.appearance
  return normalizeThemeSlot(side === 'dark' ? preferences.themeDark : preferences.themeLight, side)
}
export function paletteForId(id: string, side: ThemeSide = 'light'): Palette {
  return cache.get(id) ?? cache.get(side === 'dark' ? DEFAULT_DARK_THEME : DEFAULT_THEME)!
}
export async function loadPalette(id: string, side: ThemeSide = 'light'): Promise<Palette> {
  const known = cache.get(id)
  if (known) return known
  const loader = imports[`./palettes/${id}.json`]
  if (!loader) return paletteForId('', side)
  const existing = pending.get(id)
  if (existing) return existing
  const promise = loader()
    .then(({ default: p }) => {
      cache.set(id, p)
      return p
    })
    .finally(() => pending.delete(id))
  pending.set(id, promise)
  return promise
}
export function cssVars(p: Palette): Record<string, string> {
  const keys: Record<keyof UiColors, string> = {
    bg: 'bg',
    panel: 'panel',
    panelAlt: 'panel-alt',
    border: 'border',
    fg: 'fg',
    muted: 'muted',
    accent: 'accent',
    accentFg: 'accent-fg',
    hover: 'hover',
    active: 'active',
    selection: 'selection',
    success: 'success',
    warning: 'warning',
    danger: 'danger',
    activityBar: 'activity-bar',
    titleBar: 'title-bar',
    tabBar: 'tab-bar',
    statusBar: 'status-bar',
    tab: 'tab',
    shadow: 'shadow',
  }
  return {
    ...Object.fromEntries(
      Object.entries(keys).map(([key, css]) => [`--c-${css}`, p.ui[key as keyof UiColors]]),
    ),
    ...graphLanePaletteCssVars(p.ui.bg, p.dark, {
      panel: p.ui.panel,
      fg: p.ui.fg,
      accent: p.ui.accent,
      defaultLight: p.id === DEFAULT_THEME,
    }),
  }
}
