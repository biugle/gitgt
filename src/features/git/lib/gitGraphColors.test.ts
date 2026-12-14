// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { cssVars } from '../../../theme/palettes'
import { graphLanePaletteCssVars, graphLaneSeedColors } from '../../../theme/graphPalette'
import {
  gitLaneColor,
  gitLaneForeground,
  gitLaneKeys,
  readGitLaneForegrounds,
} from './gitGraphColors'

const expectedKeys = [
  'sky-blue',
  'red',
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
]
const expectedSeeds = [
  '#29b6f6',
  '#ff5252',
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
]

function rgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)) as [
    number,
    number,
    number,
  ]
}

function luminance(hex: string): number {
  const linear = (value: number) => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }
  const [red, green, blue] = rgb(hex).map(linear)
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

const expectedHues = expectedSeeds.map(hue)
const hueDistance = (first: number, second: number) =>
  Math.min(Math.abs(first - second), 360 - Math.abs(first - second))

it('uses the existing twelve lane colors with blue first and wraps after twelve', () => {
  expect(gitLaneKeys).toEqual(expectedKeys)
  expect(graphLaneSeedColors).toEqual(expectedSeeds)
  expect(expectedHues).toHaveLength(gitLaneKeys.length)
  expect(gitLaneKeys.map((_, lane) => gitLaneColor(lane))).toEqual(
    gitLaneKeys.map((key) => `var(--c-graph-${key})`),
  )
  expect(gitLaneColor(12)).toBe(gitLaneColor(0))
  expect(gitLaneColor(13)).toBe(gitLaneColor(1))
  expect(gitLaneColor(-1)).toBe(gitLaneColor(11))
})

it('generates visible lanes and readable branch text for every bundled theme', () => {
  const directory = new URL('../../../theme/palettes/', import.meta.url)
  for (const name of readdirSync(directory)) {
    const palette = JSON.parse(readFileSync(new URL(name, directory), 'utf8'))
    const vars = cssVars(palette)
    const background = luminance(palette.ui.bg)
    for (const [index, key] of gitLaneKeys.entries()) {
      const color = vars[`--c-graph-${key}`]
      const colorLuminance = luminance(color)
      const lineContrast = contrast(background, colorLuminance)
      const foreground = gitLaneForeground(color)
      const foregroundContrast = contrast(luminance(foreground), colorLuminance)

      expect(
        hueDistance(hue(color), expectedHues[index]),
        `${palette.id}:${key} hue drift`,
      ).toBeLessThan(index === 9 ? 16 : 5)
      expect(lineContrast, `${palette.id}:${key} line contrast`).toBeGreaterThanOrEqual(3)
      expect(foregroundContrast, `${palette.id}:${key} badge text contrast`).toBeGreaterThanOrEqual(
        4.5,
      )
    }
  }
})

it('adapts all twelve colors to custom light, dark and mid-tone backgrounds', () => {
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
      ).toBeLessThan(index === 9 ? 16 : 5)
      expect(
        contrast(background, luminance(color)),
        `${backgroundHex}:${key} contrast`,
      ).toBeGreaterThanOrEqual(3)
    }
  }
  expect(graphLanePaletteCssVars('#1f1f1f', true)['--c-action-blue']).toBe('#29b6f6')
})

it('reads foreground colors for all twelve current theme lanes', () => {
  const colors = [
    '#0e79b2',
    '#a00000',
    '#087e65',
    '#a900cc',
    '#a76600',
    '#00727d',
    '#c11864',
    '#3949ab',
    '#557e2b',
    '#6d7d84',
    '#6a4ba3',
    '#5d4037',
  ]
  vi.stubGlobal('document', { documentElement: {} })
  vi.stubGlobal('getComputedStyle', () => ({
    getPropertyValue: (property: string) =>
      colors[gitLaneKeys.findIndex((key) => property === `--c-graph-${key}`)] ?? '',
  }))
  try {
    expect(readGitLaneForegrounds()).toEqual(colors.map(gitLaneForeground))
  } finally {
    vi.unstubAllGlobals()
  }
})
