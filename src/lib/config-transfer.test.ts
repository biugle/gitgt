import { expect, it } from 'vitest'
import { DEFAULT_PREFERENCES } from './settings'
import {
  exportDocument,
  importDocument,
  MAX_SETTINGS_BYTES,
  settingsUrl,
  importGitPreferences,
} from './config-transfer'
it('round-trips complete settings and future fields across exported and legacy JSON', () => {
  const preferences = {
    ...DEFAULT_PREFERENCES,
    locale: 'ja' as const,
    fontFamily: 'custom',
    customFont: 'Consolas',
    fontWeight: 600,
    fontItalic: true,
    future: { retained: true },
  }
  expect(importDocument(exportDocument(preferences))).toEqual(preferences)
  expect(importDocument({ theme: 'dark', fontSize: 'huge', future: [1, 2] })).toEqual({
    ...DEFAULT_PREFERENCES,
    theme: 'dark',
    appearance: 'dark',
    future: [1, 2],
  })
})
it('rejects malformed, unsupported and oversized imports without applying them', () => {
  for (const value of [
    null,
    [],
    3,
    { format: 'unknown', preferences: {} },
    { format: 'appbox.preferences', preferences: [] },
    { huge: '界'.repeat(MAX_SETTINGS_BYTES) },
  ])
    expect(() => importDocument(value)).toThrow()
  expect(
    importDocument({ fontFamily: 'custom', customFont: 'Arial; color:red', fontWeight: 5000 })
      .customFont,
  ).toBe('')
})
it('accepts only explicit credential-free HTTPS imports', () => {
  expect(settingsUrl('https://example.org/settings.json')).toBe('https://example.org/settings.json')
  for (const url of [
    'http://example.org/settings.json',
    'file:///tmp/settings.json',
    'https://a:b@example.org/settings.json',
  ])
    expect(() => settingsUrl(url)).toThrow()
})

it('exports only portable Git preferences and refuses identity, credentials and executables', () => {
  const values = { 'pull.rebase': 'true', 'http.postBuffer': '1048576' }
  expect(importGitPreferences(exportDocument(DEFAULT_PREFERENCES, values))).toEqual(values)
  for (const key of [
    'user.email',
    'core.sshCommand',
    'credential.helper',
    'alias.run',
    'http.sslVerify',
  ])
    expect(() => importGitPreferences({ gitPreferences: { [key]: 'false' } })).toThrow()
  expect(() =>
    importGitPreferences({ gitPreferences: { 'http.postBuffer': '999999999999' } }),
  ).toThrow()
})
