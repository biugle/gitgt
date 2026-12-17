import { graphLaneKeys, graphLanePaletteCssVars } from '../../../theme/graphPalette'

export const gitLaneKeys = graphLaneKeys
export const gitLaneColor = (lane: number) => {
  const index = ((lane % gitLaneKeys.length) + gitLaneKeys.length) % gitLaneKeys.length
  return `var(--c-graph-${gitLaneKeys[index]})`
}
/** Filled current-branch badges use whichever foreground has the higher WCAG contrast. */
export function gitLaneForeground(color: string): string {
  const hex = color.trim().replace(/^#/, '')
  if (!/^(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(hex)) return 'var(--c-accent-fg)'
  const normalized = hex.length === 3 ? [...hex].map((value) => value + value).join('') : hex
  const linear = (value: number) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  const values = [0, 2, 4].map((offset) =>
    linear(parseInt(normalized.slice(offset, offset + 2), 16) / 255),
  )
  const luminance = values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722
  return luminance > 0.179 ? '#000000' : '#ffffff'
}
export function applyGitLanePalette(): string[] {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const vars = graphLanePaletteCssVars(
    style.getPropertyValue('--c-bg'),
    root.dataset.scheme === 'dark',
    {
      panel: style.getPropertyValue('--c-panel'),
      fg: style.getPropertyValue('--c-fg'),
      accent: style.getPropertyValue('--c-accent'),
      defaultLight: root.dataset.theme === 'default-light',
    },
  )
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value)
  return gitLaneKeys.map((key) => gitLaneForeground(vars[`--c-graph-${key}`]))
}
