// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { gitLaneColor, gitLaneForeground, gitLaneKeys } from './gitGraphColors'
it('uses one lane hue for graph lines and branch decorations', () => {
  expect([0, 1, 2, 3].map(gitLaneColor)).toEqual([
    'var(--c-accent)',
    'var(--c-warning)',
    'var(--c-success)',
    'var(--c-danger)',
  ])
  expect(new Set(gitLaneKeys).size).toBe(gitLaneKeys.length)
  expect(gitLaneColor(4)).toBe(gitLaneColor(0))
})
it('keeps filled current labels readable across every bundled light and dark palette', () => {
  const directory = new URL('../../../theme/palettes/', import.meta.url)
  const linear = (value: number) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  for (const name of readdirSync(directory)) {
    const palette = JSON.parse(readFileSync(new URL(name, directory), 'utf8'))
    for (const key of gitLaneKeys) {
      const color: string = palette.ui[key]
      const hex = color.replace('#', '')
      const channels = [0, 2, 4].map((offset) =>
        linear(parseInt(hex.slice(offset, offset + 2), 16) / 255),
      )
      const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
      const foreground = gitLaneForeground(color)
      const contrast =
        foreground === '#ffffff' ? 1.05 / (luminance + 0.05) : (luminance + 0.05) / 0.05
      expect(contrast, `${palette.id}:${key}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})
