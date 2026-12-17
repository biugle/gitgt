// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { cssVars, THEME_OPTIONS, loadPalette } from '../../../theme/palettes'
import { graphLanePaletteCssVars } from '../../../theme/graphPalette'
import { applyGitLanePalette, gitLaneColor, gitLaneForeground, gitLaneKeys } from './gitGraphColors'

const expectedKeys = [
  'blue',
  'purple',
  'green',
  'yellow',
  'cyan',
  'pink',
  'olive',
  'indigo',
  'brown',
  'berry',
  'mint',
  'peach',
  'sky-blue',
  'grass',
  'violet',
  'orange',
  'jade',
  'magenta',
  'silver',
  'red',
]
function rgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)) as [
    number,
    number,
    number,
  ]
}

function channels(hex: string) {
  const linear = (value: number) => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }
  return rgb(hex).map(linear)
}

function luminance(hex: string): number {
  const [red, green, blue] = channels(hex)
  return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

function contrast(first: number, second: number): number {
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

function hue(hex: string): number {
  const [red, green, blue] = rgb(hex).map((value) => value / 255)
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const delta = max - min
  if (delta === 0) return 0
  const value =
    max === red
      ? 60 * (((green - blue) / delta) % 6)
      : max === green
        ? 60 * ((blue - red) / delta + 2)
        : 60 * ((red - green) / delta + 4)
  return (value + 360) % 360
}

// Only use OKLab to measure the finished palette, never during painting.
function lab(hex: string) {
  const [r, g, b] = channels(hex)
  const l = Math.cbrt(0.41222147 * r + 0.53633254 * g + 0.05144599 * b)
  const m = Math.cbrt(0.2119035 * r + 0.68069955 * g + 0.10739696 * b)
  const s = Math.cbrt(0.08830246 * r + 0.28171884 * g + 0.6299787 * b)
  return [
    0.21045426 * l + 0.79361779 * m - 0.00407205 * s,
    1.9779985 * l - 2.42859221 * m + 0.45059371 * s,
    0.02590404 * l + 0.78277177 * m - 0.80867577 * s,
  ]
}

function mix(ink: string, base: string, weight: number) {
  const background = rgb(base)
  return (
    '#' +
    rgb(ink)
      .map((v, i) =>
        Math.round(v * weight + background[i] * (1 - weight))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

const expectedHues = [
  213, 268, 145, 45, 189, 333, 65, 233, 31, 317, 159, 12, 202, 91, 279, 25, 174, 300, 213, 355,
]
const graphVarsFor = (palette: Awaited<ReturnType<typeof loadPalette>>) =>
  graphLanePaletteCssVars(palette.ui.bg, palette.dark, {
    panel: palette.ui.panel,
    fg: palette.ui.fg,
    accent: palette.ui.accent,
    defaultLight: palette.id === 'default-light',
  })
const hueDistance = (first: number, second: number) =>
  Math.min(Math.abs(first - second), 360 - Math.abs(first - second))

it('starts with blue, purple, green, yellow and cyan and cycles every 20 lanes', () => {
  expect(gitLaneKeys).toEqual(expectedKeys)
  expect(new Set(gitLaneKeys).size).toBe(20)
  for (let i = -1; i < 64; i++) {
    expect(gitLaneColor(i)).toBe('var(--c-graph-' + expectedKeys[(i + 20) % 20] + ')')
  }
})

it('keeps graph lane colors out of shell first paint', async () => {
  const css = readFileSync(new URL('../../../styles.css', import.meta.url), 'utf8')
  for (const dark of [false, true]) {
    const palette = await loadPalette(dark ? 'dark-modern' : 'default-light')
    const vars = graphVarsFor(palette)
    const fallback = css.split(dark ? ":root[data-scheme='dark'] {" : ':root {')[1].split('}')[0]
    expect(Object.keys(cssVars(palette)).some((key) => key.startsWith('--c-graph-'))).toBe(false)
    expect(fallback).not.toContain('--c-graph-')
    expect(Object.keys(vars).every((key) => key.startsWith('--c-graph-'))).toBe(true)
  }
})

it('keeps lanes distinct and text legible on normal, hovered and selected rows in each theme', async () => {
  for (const option of THEME_OPTIONS) {
    const palette = await loadPalette(option.id, option.dark ? 'dark' : 'light')
    expect(palette.id).toBe(option.id)
    const { id, ui, dark } = palette
    const vars = graphVarsFor(palette)
    const surfaces = [
      ui.bg,
      mix(ui.fg, ui.bg, 0.06),
      id === 'default-light' ? mix(ui.fg, ui.panel, 0.08) : mix(ui.accent, ui.panel, 0.18),
    ]
    const colors = gitLaneKeys.map((key) => vars['--c-graph-' + key])
    const labs = colors.map(lab)
    expect(new Set(colors).size).toBe(20)
    for (const [index, color] of colors.entries()) {
      const label = id + ':' + gitLaneKeys[index]
      expect(hueDistance(hue(color), expectedHues[index]), label + ' hue').toBeLessThan(5)
      if (!dark) {
        // Keep paper and eye-care themes in a narrow ink range without muting neighboring hues.
        const [lightness, a, b] = labs[index]
        expect(lightness, label + ' lightness').toBeGreaterThan(0.48)
        expect(lightness, label + ' lightness').toBeLessThan(0.64)
        expect(Math.hypot(a, b), label + ' chroma').toBeLessThan(0.19)
      }
      for (let j = 0; j < index; j++) {
        const distance = Math.hypot(...labs[index].map((v, k) => v - labs[j][k]))
        const adjacent = index - j === 1 || index - j === colors.length - 1
        expect(distance, label + ' vs ' + gitLaneKeys[j]).toBeGreaterThan(adjacent ? 0.14 : 0.05)
      }
      const tone = luminance(color)
      expect(
        contrast(luminance(gitLaneForeground(color)), tone),
        label + ' current',
      ).toBeGreaterThanOrEqual(4.5)
      // Match the three translucent branch treatments in git.css; tags
      // and tracking states have their own colors, not the lane hue.
      const ink = dark ? mix(color, '#ffffff', 0.42) : mix(color, '#000000', 0.65)
      for (const bg of surfaces) {
        expect(contrast(luminance(bg), tone), label + ' on ' + bg).toBeGreaterThanOrEqual(3)
        for (const [role, weight, fill] of [
          ['local', 1, 0.16],
          ['remote HEAD', 0.9, 0.12],
          ['remote', 0.8, 0.07],
        ] as const) {
          const text = mix(ink, ui.fg, weight)
          expect(
            contrast(luminance(text), luminance(mix(color, bg, fill))),
            label + ' ' + role + ' on ' + bg,
          ).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  }
})

it('adapts all twenty colors to custom light, dark and mid-tone backgrounds', () => {
  for (const [backgroundHex, dark] of [
    ['#ffffff', false],
    ['#1f1f1f', true],
    ['#777777', false],
    ['#777777', true],
  ] as const) {
    const background = luminance(backgroundHex)
    const vars = graphLanePaletteCssVars(backgroundHex, dark)
    for (const [index, key] of gitLaneKeys.entries()) {
      const color = vars[`--c-graph-${key}`]
      expect(
        hueDistance(hue(color), expectedHues[index]),
        `${backgroundHex}:${key} hue drift`,
      ).toBeLessThan(5)
      expect(
        contrast(background, luminance(color)),
        `${backgroundHex}:${key} contrast`,
      ).toBeGreaterThanOrEqual(3)
    }
  }
})

it('applies active theme lane colors before deriving badge foregrounds', async () => {
  let palette = await loadPalette('default-light')
  const applied = new Map<string, string>()
  const root = {
    dataset: { theme: palette.id, scheme: 'light' },
    style: {
      setProperty: vi.fn((key: string, value: string) => applied.set(key, value)),
    },
  }
  vi.stubGlobal('document', { documentElement: root })
  vi.stubGlobal('getComputedStyle', () => ({
    getPropertyValue: (property: string) => {
      const name = property.replace('--c-', '') as keyof typeof palette.ui
      return name in palette.ui ? palette.ui[name] : ''
    },
  }))
  try {
    for (const id of ['default-light', 'dark-modern', 'tide'] as const) {
      palette = await loadPalette(id, id === 'dark-modern' ? 'dark' : 'light')
      root.dataset.theme = palette.id
      root.dataset.scheme = palette.dark ? 'dark' : 'light'
      applied.clear()
      const vars = graphVarsFor(palette)
      expect(applyGitLanePalette()).toEqual(
        gitLaneKeys.map((key) => gitLaneForeground(vars['--c-graph-' + key])),
      )
      for (const key of gitLaneKeys)
        expect(applied.get('--c-graph-' + key)).toBe(vars['--c-graph-' + key])
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
