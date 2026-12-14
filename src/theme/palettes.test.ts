import { expect, it } from 'vitest'
import { loadPalette, THEME_OPTIONS } from './palettes'

function luminance(hex: string): number {
  const channels = [1, 3, 5].map(
    (offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
  )
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  )
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

it('keeps foreground and muted text readable across every registered palette surface', async () => {
  const palettes = await Promise.all(
    THEME_OPTIONS.map((option) => loadPalette(option.id, option.dark ? 'dark' : 'light')),
  )

  for (const palette of palettes) {
    for (const foreground of ['fg', 'muted'] as const) {
      for (const surface of ['bg', 'panel', 'panelAlt'] as const) {
        expect(
          contrastRatio(palette.ui[foreground], palette.ui[surface]),
          `${palette.id}: ${foreground} on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  }
})
