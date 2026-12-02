// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { gitButtonColors } from './gitButtonColors'

function luminance(color: string) {
  const hex = color.replace('#', '')
  const values = [0, 2, 4].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722
}
it('keeps normal and hovered primary/destructive actions readable across every shipped palette', () => {
  const directory = new URL('../../../theme/palettes/', import.meta.url)
  for (const name of readdirSync(directory)) {
    const palette = JSON.parse(readFileSync(new URL(name, directory), 'utf8'))
    const accent = luminance(palette.ui.accent),
      foreground = luminance(palette.ui.accentFg)
    expect(
      (Math.max(accent, foreground) + 0.05) / (Math.min(accent, foreground) + 0.05),
      `${palette.id}:shell`,
    ).toBeGreaterThanOrEqual(4.5)
    for (const key of ['accent', 'danger']) {
      const colors = gitButtonColors(palette.ui[key])
      for (const [background, foreground] of [
        [colors.background, colors.foreground],
        [colors.hover, colors.hoverForeground],
      ]) {
        const value = luminance(background)
        const contrast = foreground === '#ffffff' ? 1.05 / (value + 0.05) : (value + 0.05) / 0.05
        expect(contrast, `${palette.id}:${key}:${background}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  }
})
