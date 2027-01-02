import { expect, it } from 'vitest'
import { DEFAULT_PREFERENCES, escapeHtml, normalizePreferences } from './settings'
it('preserves future settings while independently defaulting malformed preferences', () => {
  expect(
    normalizePreferences({
      schemaVersion: 7,
      theme: 'unknown',
      locale: 'en',
      reduceMotion: 'yes',
      future: { retained: true },
      lastUpdateCheckAt: 1e20,
    }),
  ).toEqual({ ...DEFAULT_PREFERENCES, schemaVersion: 7, locale: 'en', future: { retained: true } })
  expect(normalizePreferences([])).toEqual(DEFAULT_PREFERENCES)
})
it('recommends update checking while retaining an explicit opt-out', () => {
  expect(DEFAULT_PREFERENCES.checkUpdatesOnLaunch).toBe(true)
  expect(normalizePreferences({ checkUpdatesOnLaunch: false }).checkUpdatesOnLaunch).toBe(false)
})
it('keeps the menu bar optional and preserves its selection independently', () => {
  expect(normalizePreferences({})).toMatchObject({ menuBarEnabled: false, menuBarIcon: 'logo' })
  expect(normalizePreferences({ menuBarEnabled: false, menuBarIcon: 'dog' })).toMatchObject({
    menuBarEnabled: false,
    menuBarIcon: 'dog',
  })
  expect(normalizePreferences({ menuBarEnabled: true, menuBarIcon: 'future-icon' })).toMatchObject({
    menuBarEnabled: true,
    menuBarIcon: 'future-icon',
  })
  expect(normalizePreferences({ menuBarEnabled: 'yes', menuBarIcon: '../../icon' })).toMatchObject({
    menuBarEnabled: false,
    menuBarIcon: 'logo',
  })
})
it('downloads updates automatically by default while installing stays manual', () => {
  expect(DEFAULT_PREFERENCES.downloadUpdatesAutomatically).toBe(true)
  expect(normalizePreferences({}).downloadUpdatesAutomatically).toBe(true)
  expect(
    normalizePreferences({ downloadUpdatesAutomatically: false }).downloadUpdatesAutomatically,
  ).toBe(false)
  expect(
    normalizePreferences({ downloadUpdatesAutomatically: 'yes' }).downloadUpdatesAutomatically,
  ).toBe(true)
})
it('defaults commit push on and preserves independent per-repository choices', () => {
  expect(
    normalizePreferences({
      gitRepositoryViews: {
        '/repo/default': {},
        '/repo/disabled': { pushAfterCommit: false },
        '/repo/enabled': { pushAfterCommit: true },
        '/repo/invalid': { pushAfterCommit: 'yes' },
      },
    }).gitRepositoryViews,
  ).toEqual({
    '/repo/default': { pushAfterCommit: true },
    '/repo/disabled': { pushAfterCommit: false },
    '/repo/enabled': { pushAfterCommit: true },
    '/repo/invalid': { pushAfterCommit: true },
  })
})
it('migrates legacy file trees and normalizes each repository file view independently', () => {
  const settings = normalizePreferences({
    gitRepositoryViews: {
      '/legacy': { stagedTree: false, changesTree: true },
      '/mixed': {
        stagedTree: true,
        stagedMode: 'group',
        changesMode: 'list',
        historyMode: 'tree',
        branchTree: true,
      },
      '/invalid': {
        stagedMode: ['group'],
        changesMode: 1,
        changesTree: true,
        historyMode: 'group',
      },
      '/future': { stagedMode: 'tree', changesMode: 'group', historyMode: 'unknown' },
    },
  })
  expect(settings.gitRepositoryViews).toEqual({
    '/legacy': { stagedMode: 'list', changesMode: 'tree', pushAfterCommit: true },
    '/mixed': {
      stagedMode: 'group',
      changesMode: 'list',
      historyMode: 'tree',
      branchTree: true,
      pushAfterCommit: true,
    },
    '/invalid': { changesMode: 'tree', historyMode: 'group', pushAfterCommit: true },
    '/future': { stagedMode: 'tree', changesMode: 'group', pushAfterCommit: true },
  })
  expect(normalizePreferences(settings).gitRepositoryViews).toEqual(settings.gitRepositoryViews)
})
it('defaults to a complete ISO-style timestamp while preserving manual and future choices', () => {
  expect(normalizePreferences({}).dateFormat).toBe('iso')
  expect(normalizePreferences({ dateFormat: null }).dateFormat).toBe('iso')
  for (const dateFormat of ['system', 'dmy', 'future'])
    expect(normalizePreferences({ dateFormat }).dateFormat).toBe(dateFormat)
})
it.each([false, true, undefined, null, 0, 'false'])(
  'retains the separate encoding preference %s across editor toggles',
  (showFileEncoding) => {
    const saved = normalizePreferences({ builtinTextEditor: false, showFileEncoding })
    expect(normalizePreferences({ ...saved, builtinTextEditor: true }).showFileEncoding).toBe(
      showFileEncoding !== false,
    )
  },
)

it('keeps editor availability, editor coloring and Git preview coloring independent', () => {
  for (const builtinTextEditor of [undefined, true, false, 'true']) {
    for (const editorSyntaxHighlight of [undefined, true, false, 0]) {
      for (const gitSyntaxHighlight of [true, false]) {
        const saved = normalizePreferences({
          builtinTextEditor,
          editorSyntaxHighlight,
          gitSyntaxHighlight,
        })
        expect(saved).toMatchObject({
          builtinTextEditor: builtinTextEditor === true,
          editorSyntaxHighlight: editorSyntaxHighlight !== false,
          gitSyntaxHighlight,
        })
        expect(normalizePreferences(JSON.parse(JSON.stringify(saved)))).toEqual(saved)
      }
    }
  }
})

it('escapes external names and release notes instead of executing markup', () => {
  expect(escapeHtml('<img src="x" onerror="run()">')).toBe(
    '&lt;img src=&quot;x&quot; onerror=&quot;run()&quot;&gt;',
  )
})

it('migrates schema-one typography and keeps new code and interface controls independent', () => {
  expect(
    normalizePreferences({
      schemaVersion: 1,
      theme: 'dark',
      fontSize: 15,
      fontWeight: 600,
      fontItalic: true,
    }),
  ).toMatchObject({
    schemaVersion: 2,
    appearance: 'dark',
    theme: 'dark',
    fontSize: 15,
    uiFontSize: 15,
    fontWeight: 600,
    uiFontWeight: 600,
    fontItalic: true,
    uiFontItalic: true,
  })
  expect(
    normalizePreferences({ schemaVersion: 2, fontSize: 24, fontWeight: 900, fontItalic: true }),
  ).toMatchObject({
    fontSize: 24,
    fontWeight: 900,
    fontItalic: true,
    uiFontSize: 14,
    uiFontWeight: 400,
    uiFontItalic: false,
  })
})

it('preserves future palettes while independently correcting wrong-side and malformed known slots', () => {
  expect(
    normalizePreferences({
      appearance: 'light',
      theme: 'dark',
      themeLight: 'dracula',
      themeDark: 'tide',
      uiFontSize: 24,
      uiFontWeight: 350,
    }),
  ).toMatchObject({
    appearance: 'light',
    theme: 'light',
    themeLight: 'default-light',
    themeDark: 'dark-modern',
    uiFontSize: 14,
    uiFontWeight: 400,
  })
  expect(
    normalizePreferences({ themeLight: 'future-day', themeDark: 'future-night', ligatures: true }),
  ).toMatchObject({
    themeLight: 'future-day',
    themeDark: 'future-night',
    ligatures: true,
  })
})

it('defaults fresh appearance to system palettes and regular system typography', () => {
  expect(normalizePreferences({})).toMatchObject({
    appearance: 'system',
    theme: 'system',
    themeLight: 'default-light',
    themeDark: 'dark-modern',
    fontFamily: 'system',
    fontSize: 12,
    uiFontSize: 14,
    fontWeight: 400,
    uiFontWeight: 400,
    fontItalic: false,
    uiFontItalic: false,
  })
})

it('retains explicit appearance and typography through serialized preference reloads', () => {
  const chosen = {
    schemaVersion: 2,
    appearance: 'dark',
    themeLight: 'github-light',
    themeDark: 'dracula',
    fontFamily: 'fira',
    fontSize: 16,
    uiFontSize: 13,
    fontWeight: 600,
    uiFontWeight: 500,
    fontItalic: true,
    uiFontItalic: true,
  }
  const saved = normalizePreferences(chosen)
  expect(normalizePreferences(JSON.parse(JSON.stringify(saved)))).toMatchObject(chosen)
})

it('migrates the old default light palette ID without changing manual dark choices or future fields', () => {
  const next = normalizePreferences({
    themeLight: 'tide',
    themeDark: 'dracula',
    future: { enabled: true },
  })
  expect(next.themeLight).toBe('default-light')
  expect(next.themeDark).toBe('dracula')
  expect(next.future).toEqual({ enabled: true })
})
