export const graphLaneKeys = [
  'red',
  'sky-blue',
  'jade',
  'purple',
  'orange',
  'cyan',
  'pink',
  'indigo',
  'grass',
  'silver',
  'violet',
  'brown',
] as const

export const graphLaneSeedColors = [
  '#ff5252',
  '#29b6f6',
  '#26c6a6',
  '#e040fb',
  '#ffb300',
  '#26c6da',
  '#ff4f9e',
  '#7986cb',
  '#9ccc65',
  '#eceff1',
  '#9575cd',
  '#795548',
] as const

const graphContrastTarget = 3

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
  const [hue, saturation, seedLightness] = rgbHsl(seed)
  if (contrastRatio(relativeLuminance(seed), backgroundLuminance) >= contrastTarget)
    return hex(seed)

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

/** Preserves the requested lane palette while adapting colors to the active theme. */
export function graphLanePaletteCssVars(background: string, dark: boolean): Record<string, string> {
  const rgb = parseHex(background) ?? (dark ? [31, 31, 31] : [255, 255, 255])
  const backgroundLuminance = relativeLuminance(rgb)
  const preferredLightness = dark ? 0.7 : 0.38
  return {
    ...Object.fromEntries(
      graphLaneKeys.map((key, index) => [
        '--c-graph-' + key,
        colorForLane(graphLaneSeedColors[index], backgroundLuminance, preferredLightness),
      ]),
    ),
    '--c-action-blue': colorForLane(
      graphLaneSeedColors[1],
      backgroundLuminance,
      preferredLightness,
      4.5,
    ),
  }
}
