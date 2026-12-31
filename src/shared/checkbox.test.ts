import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { checkbox } from '../views/controls'

type UiColors = { panel: string; border: string; fg: string; accent: string; accentFg: string }
const paletteRoot = resolve(process.cwd(), 'src/theme/palettes')
const palettes = readdirSync(paletteRoot)
  .filter((file) => file.endsWith('.json'))
  .map((file) => JSON.parse(readFileSync(join(paletteRoot, file), 'utf8')) as { ui: UiColors })
const checkboxCss = readFileSync(resolve(process.cwd(), 'src/shared/checkbox.css'), 'utf8')

function rgb(hex: string) {
  return hex
    .slice(1)
    .match(/.{2}/g)!
    .map((channel) => parseInt(channel, 16) / 255)
}

function luminance(color: number[]) {
  const linear = color.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  )
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(first: number[], second: number[]) {
  const a = luminance(first)
  const b = luminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function mix(first: string, second: string, amount: number) {
  return rgb(first).map((channel, index) => channel * amount + rgb(second)[index] * (1 - amount))
}

it('shows only a dash for a partial selection even if the checkbox was previously checked', () => {
  const fixture = document.createElement('div')
  fixture.innerHTML = `<style>${checkboxCss}</style>${checkbox('all', '', false, 'All')}`
  document.body.append(fixture)
  try {
    const input = fixture.querySelector('input')!
    const check = fixture.querySelector('.checkbox-mark')!
    for (const checked of [true, false]) {
      input.checked = checked
      for (const mixed of [false, true, false]) {
        input.indeterminate = mixed
        const mark = getComputedStyle(check)
        expect(mark.display !== 'none').toBe(checked || mixed)
        expect(mark.width).toBe(mixed ? '10px' : '14px')
        expect(mark.height).toBe(mixed ? '2px' : '14px')
      }
    }
  } finally {
    fixture.remove()
  }
})

it('keeps unchecked borders and checked marks readable in every registered palette', () => {
  expect(checkboxCss).toContain('var(--c-fg) 88%, var(--c-border)')
  expect(checkboxCss).toMatch(/\.checkbox-control \.checkbox-mark\s*\{[^}]*width:\s*14px/)
  expect(checkboxCss).toMatch(/\.checkbox-control \.checkbox-mark\s*\{[^}]*height:\s*14px/)
  expect(checkboxCss).toMatch(/\.checkbox-control \.checkbox-mark\s*\{[^}]*stroke-width:\s*3\.5/)
  expect(palettes).toHaveLength(21)
  for (const { ui } of palettes) {
    expect(contrast(mix(ui.fg, ui.border, 0.88), rgb(ui.panel))).toBeGreaterThanOrEqual(3)
    expect(contrast(rgb(ui.accentFg), rgb(ui.accent))).toBeGreaterThanOrEqual(4.5)
  }
})
