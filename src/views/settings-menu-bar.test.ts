import { expect, it, vi } from 'vitest'
import { DEFAULT_PREFERENCES } from '../lib/settings'
import { bindAppearanceControls, renderSettings } from './settings'

vi.mock('../lib/api', () => ({ native: true }))

it('shows ten accessible icon choices on macOS and saves the icon separately from visibility', () => {
  const root = document.createElement('div')
  const preferences = { ...DEFAULT_PREFERENCES, locale: 'en' as const }
  const context = {
    preferences,
    info: {
      name: 'GitGT',
      version: '0.1.0',
      platform: 'macos',
      architecture: 'aarch64',
      debug: false,
      updatesReady: false,
    },
    section: 'general' as const,
    loadFailed: false,
    updateState: 'idle' as const,
    updateVersion: '',
    updateNotes: '',
    updateProgress: '',
    transferBusy: false,
    configurationUrl: '',
  }
  root.innerHTML = renderSettings(context)
  const choices = [...root.querySelectorAll<HTMLButtonElement>('[data-menu-bar-icon]')]
  expect(choices.map((choice) => choice.dataset.menuBarIcon)).toEqual([
    'logo',
    'dog',
    'cat',
    'rabbit',
    'tiger',
    'snake',
    'dragon',
    'chick',
    'duck',
    'pig',
  ])
  expect(
    choices.every((choice) => choice.title && choice.getAttribute('aria-label') === choice.title),
  ).toBe(true)
  expect(choices[0].getAttribute('aria-pressed')).toBe('true')
  const toggle = root.querySelector<HTMLButtonElement>('[data-switch="menuBarEnabled"]')!
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  const patch = vi.fn(async () => true)
  bindAppearanceControls(root, preferences, patch)
  choices[1].click()
  toggle.click()
  expect(patch.mock.calls).toEqual([[{ menuBarIcon: 'dog' }], [{ menuBarEnabled: true }]])
  root.innerHTML = renderSettings({
    ...context,
    preferences: { ...preferences, menuBarIcon: 'pig' },
  })
  expect(root.querySelector('[data-menu-bar-icon="pig"]')?.getAttribute('aria-pressed')).toBe(
    'true',
  )
  root.innerHTML = renderSettings({ ...context, info: { ...context.info, platform: 'windows' } })
  expect(root.querySelector('[data-menu-bar-icon]')).toBeNull()
  expect(root.querySelector('[data-switch="menuBarEnabled"]')).toBeNull()
})
