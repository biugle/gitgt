// Position in this table is the stable color identity, shared by paths,
// nodes and branch badges. A gold ink on paper and a bright yellow on
// charcoal, for example, keep the same hue without clipping the light side.
const graphLaneTones = [
  // Key, light surface, dark surface
  ['blue', '#3583d0', '#5ca9ff'],
  ['purple', '#8a4cc1', '#ba7fff'],
  ['green', '#21754a', '#5bca86'],
  ['yellow', '#b27a03', '#f3c647'],
  ['cyan', '#21879c', '#52d1e9'],
  ['pink', '#bf5186', '#eb86b4'],
  ['olive', '#83862a', '#d1d75c'],
  ['indigo', '#5360a8', '#8998ff'],
  ['brown', '#865a2e', '#d29a60'],
  ['berry', '#974580', '#e872c7'],
  ['mint', '#539178', '#89e8c6'],
  ['peach', '#a9432a', '#ffa28b'],
  ['sky-blue', '#2a6897', '#91cff8'],
  ['grass', '#4b7517', '#90cb5b'],
  ['violet', '#8f60a5', '#b592c8'],
  ['orange', '#cb6822', '#ff9d51'],
  ['jade', '#13706d', '#33c0ae'],
  ['magenta', '#ae50af', '#ed87ec'],
  ['silver', '#67727f', '#c5cbd3'],
  ['red', '#c64a58', '#ff707b'],
] as const
export const graphLaneKeys = graphLaneTones.map(([key]) => key)

// A small margin above 3:1 covers rounding when the browser blends a row.
const graphContrastTarget = 3.1
const actionBlue = '#29b6f6'

type Rgb = [number, number, number]

function parseHex(value: string): Rgb | null {
  const hex = value.trim().replace(/^#/, '')
  if (!/^(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(hex)) return null
  const normalized = hex.length === 3 ? [...hex].map((channel) => channel + channel).join('') : hex
  return [0, 2, 4].map((offset) => parseInt(normalized.slice(offset, offset + 2), 16)) as Rgb
}

function hslRgb(hue: number, saturation: number, lightness: number): Rgb {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
  const segment = hue / 60
  const secondary = chroma * (1 - Math.abs((segment % 2) - 1))
  const base = lightness - chroma / 2
  const [red, green, blue] =
    segment < 1
      ? [chroma, secondary, 0]
      : segment < 2
        ? [secondary, chroma, 0]
        : segment < 3
          ? [0, chroma, secondary]
          : segment < 4
            ? [0, secondary, chroma]
            : segment < 5
              ? [secondary, 0, chroma]
              : [chroma, 0, secondary]
  return [red, green, blue].map((channel) => Math.round((channel + base) * 255)) as Rgb
}

function rgbHsl([red, green, blue]: Rgb): [number, number, number] {
  const channels = [red, green, blue].map((value) => value / 255)
  const max = Math.max(...channels)
  const min = Math.min(...channels)
  const delta = max - min
  const lightness = (max + min) / 2
  if (delta === 0) return [0, 0, lightness]

  const saturation = delta / (1 - Math.abs(2 * lightness - 1))
  const [first, second, third] = channels
  const rawHue =
    max === first
      ? 60 * (((second - third) / delta) % 6)
      : max === second
        ? 60 * ((third - first) / delta + 2)
        : 60 * ((first - second) / delta + 4)
  return [(rawHue + 360) % 360, saturation, lightness]
}

function relativeLuminance([red, green, blue]: Rgb): number {
  const linear = (value: number) => {
    const srgb = value / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  }
  return linear(red) * 0.2126 + linear(green) * 0.7152 + linear(blue) * 0.0722
}

function contrastRatio(first: number, second: number): number {
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

function hex([red, green, blue]: Rgb): string {
  return '#' + [red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')
}

function colorForLane(
  seedColor: string,
  backgroundLuminance: number,
  preferredLightness: number,
  contrastTarget = graphContrastTarget,
): string {
  const seed = parseHex(seedColor) ?? [255, 255, 255]
  if (contrastRatio(relativeLuminance(seed), backgroundLuminance) >= contrastTarget)
    return hex(seed)
  const [hue, saturation, seedLightness] = rgbHsl(seed)

  let best:
    { color: string; distance: number; themeDistance: number; lightness: number } | undefined
  for (let step = 1; step < 100; step++) {
    const lightness = step / 100
    const color = hslRgb(hue, saturation, lightness)
    if (contrastRatio(relativeLuminance(color), backgroundLuminance) < contrastTarget) continue
    const distance = Math.abs(lightness - seedLightness)
    const themeDistance = Math.abs(lightness - preferredLightness)
    if (
      !best ||
      distance < best.distance ||
      (distance === best.distance && themeDistance < best.themeDistance) ||
      (distance === best.distance &&
        themeDistance === best.themeDistance &&
        lightness < best.lightness)
    ) {
      best = { color: hex(color), distance, themeDistance, lightness }
    }
  }
  return best?.color ?? hex(hslRgb(hue, saturation, preferredLightness))
}

type GraphRowColors = { panel: string; fg: string; accent: string; defaultLight: boolean }

// Match the sRGB hover and selected fills in styles.css. Fit the least
// favorable real surface once when applying a theme, never per graph row.
function graphSurfaceLuminance(background: Rgb, dark: boolean, row?: GraphRowColors) {
  const plain = relativeLuminance(background)
  if (!row) return plain
  const mix = (base: Rgb, tint: string, weight: number) => {
    const ink = parseHex(tint) ?? base
    return relativeLuminance(base.map((c, i) => c + (ink[i] - c) * weight) as Rgb)
  }
  const hover = mix(background, row.fg, 0.06)
  const selected = mix(
    parseHex(row.panel) ?? background,
    row.defaultLight ? row.fg : row.accent,
    row.defaultLight ? 0.08 : 0.18,
  )
  return dark ? Math.max(plain, hover, selected) : Math.min(plain, hover, selected)
}

export function graphLanePaletteCssVars(
  background: string,
  dark: boolean,
  row?: GraphRowColors,
): Record<string, string> {
  const rgb = parseHex(background) ?? (dark ? [31, 31, 31] : [255, 255, 255])
  const surface = graphSurfaceLuminance(rgb, dark, row)
  const preferredLightness = dark ? 0.7 : 0.38
  return {
    ...Object.fromEntries(
      graphLaneTones.map(([key, light, night]) => [
        '--c-graph-' + key,
        colorForLane(dark ? night : light, surface, preferredLightness),
      ]),
    ),
    '--c-action-blue': colorForLane(actionBlue, relativeLuminance(rgb), preferredLightness, 4.5),
  }
}
