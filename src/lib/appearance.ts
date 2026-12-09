import { appearance as productAppearance } from '../../app.config.json'
import { productStorageNamespace } from './product'
import type { Preferences } from './settings'
import { cssVars, loadPalette, paletteForId, selectedTheme } from '../theme/palettes'

function fontFamily(preferences: Preferences): string {
  const system = productAppearance.fontFamilies.find((font) => font.id === 'system')!.family
  if (preferences.fontFamily === 'custom')
    return preferences.customFont ? `"${preferences.customFont}", ${system}` : system
  return (
    productAppearance.fontFamilies.find((font) => font.id === preferences.fontFamily)?.family ||
    system
  )
}
export function applyTypography(preferences: Preferences): void {
  const root = document.documentElement
  root.style.setProperty('--font-mono', fontFamily(preferences))
  root.style.setProperty('--code-fs', `${preferences.fontSize}px`)
  root.style.setProperty('--code-font-weight', String(preferences.fontWeight))
  root.style.setProperty('--code-font-style', preferences.fontItalic ? 'italic' : 'normal')
  root.style.setProperty('--ui-fs', `${preferences.uiFontSize}px`)
  root.style.setProperty('--ui-font-weight', String(preferences.uiFontWeight))
  root.style.setProperty('--ui-font-style', preferences.uiFontItalic ? 'italic' : 'normal')
  root.style.setProperty('--font-family', 'var(--font-sans)')
  root.style.setProperty('--font-size', `${preferences.uiFontSize}px`)
  root.style.setProperty('--font-weight', String(preferences.uiFontWeight))
  root.style.setProperty('--font-style', preferences.uiFontItalic ? 'italic' : 'normal')
  if (preferences.ligatures) root.dataset.ligatures = 'on'
  else delete root.dataset.ligatures
  root.dataset.density = preferences.density
}
export async function loadAppearance(preferences: Preferences): Promise<void> {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches
  const side =
    preferences.appearance === 'system' ? (dark ? 'dark' : 'light') : preferences.appearance
  await Promise.all([
    loadPalette(selectedTheme(preferences, dark), side),
    !['system', 'custom', 'consolas'].includes(preferences.fontFamily)
      ? import('../font-faces.css')
      : Promise.resolve(),
  ])
}
export function applyPalette(preferences: Preferences, systemDark: boolean): boolean {
  const side =
    preferences.appearance === 'system' ? (systemDark ? 'dark' : 'light') : preferences.appearance
  const palette = paletteForId(selectedTheme(preferences, systemDark), side)
  const root = document.documentElement
  for (const [key, value] of Object.entries(cssVars(palette))) root.style.setProperty(key, value)
  root.dataset.theme = palette.id
  root.dataset.scheme = palette.dark ? 'dark' : 'light'
  root.style.colorScheme = palette.dark ? 'dark' : 'light'
  window.dispatchEvent(new Event('gitgt:palette'))
  try {
    localStorage.setItem(
      `${productStorageNamespace}.appearance`,
      JSON.stringify({
        id: palette.id,
        mode: preferences.appearance,
        dark: palette.dark,
        vars: cssVars(palette),
      }),
    )
  } catch {
    /* Optional first-paint cache. */
  }
  return palette.dark
}
