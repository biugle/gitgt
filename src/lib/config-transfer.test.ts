import { expect, it } from 'vitest'
import { DEFAULT_PREFERENCES } from './settings'
import {
  exportDocument,
  importDocument,
  MAX_SETTINGS_BYTES,
  settingsUrl,
  importGitPreferences,
  mergeImportedPreferences,
  importActions,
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

it('transfers groups and texts while preserving local projects, paths and future settings', () => {
  const current = {
    ...DEFAULT_PREFERENCES,
    defaultCloneDirectory: '/local/clone',
    workspace: {
      groups: [{ id: 'default', name: '' }],
      tabs: [{ root: '/local/repo', name: 'Local', groupId: 'default' }],
      recent: [],
    },
    future: { kept: true },
  }
  const exported = exportDocument(
    {
      ...DEFAULT_PREFERENCES,
      defaultCloneDirectory: '/other/clone',
      gitSearchTemplates: ['important'],
      gitRecentSearches: ['recent'],
      commitMessageTemplates: ['common commit'],
      workspace: {
        groups: [
          { id: 'default', name: '' },
          { id: 'team', name: 'Team' },
        ],
        tabs: [{ root: '/other/repo' }],
        recent: [],
      },
    },
    undefined,
    {
      platform: 'macos',
      actions: [{ id: 'my-action', name: 'My action', command: 'echo example' }],
    },
  )
  expect(JSON.stringify(exported)).not.toContain('/other/')
  const merged = mergeImportedPreferences(exported, current)
  expect(merged.defaultCloneDirectory).toBe('/local/clone')
  expect((merged.workspace as { tabs: { root: string }[] }).tabs[0].root).toBe('/local/repo')
  expect((merged.workspace as { groups: unknown[] }).groups).toHaveLength(2)
  expect(merged.gitSearchTemplates).toEqual(['important'])
  expect(merged.commitMessageTemplates).toEqual(['common commit'])
  expect(merged.future).toEqual({ kept: true })
  expect(importActions(exported)?.platform).toBe('macos')
  expect(() =>
    mergeImportedPreferences(
      { ...exported, actions: { platform: 'macos', actions: [{ id: 1 }] } },
      current,
    ),
  ).toThrow()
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
it('rejects Actions whose combined scripts exceed the native storage limit', () => {
  expect(() =>
    importActions({
      actions: {
        platform: 'macos',
        actions: Array.from({ length: 8 }, (_, index) => ({
          id: `action-${index}`,
          name: `Action ${index}`,
          command: 'x'.repeat(8192),
        })),
      },
    }),
  ).toThrow('Actions configuration is too large')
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

it('exports only portable Git preferences and includes identity and refuses credentials and executables', () => {
  const values = {
    'pull.rebase': 'true',
    'http.postBuffer': '1048576',
    'user.name': 'Demo',
    'user.email': 'demo@example.invalid',
    'http.sslVerify': 'false',
  }
  expect(importGitPreferences(exportDocument(DEFAULT_PREFERENCES, values))).toEqual(values)
  for (const key of ['core.sshCommand', 'credential.helper'])
    expect(() => importGitPreferences({ gitPreferences: { [key]: 'false' } })).toThrow()
  expect(() =>
    importGitPreferences({ gitPreferences: { 'http.postBuffer': '999999999999' } }),
  ).toThrow()
})

it('includes portable aliases and URL rewrites while rejecting executable or credential-bearing entries', () => {
  const portable = {
    'alias.st': 'status -sb',
    'url.https://example.invalid/.insteadof': 'git://example.invalid/',
  }
  expect(importGitPreferences({ gitPreferences: portable })).toEqual(portable)
  for (const entry of [
    { 'alias.run': '!echo unsafe' },
    { 'alias.st': 'status /local/path' },
    { 'url.https://user:secret@example.invalid/.insteadof': 'git://example.invalid/' },
  ])
    expect(() => importGitPreferences({ gitPreferences: entry })).toThrow()
})

it('omits nested secrets and paths without discarding portable future preferences', () => {
  const exported = exportDocument({
    ...DEFAULT_PREFERENCES,
    future: { choice: 'keep', credentials: { token: 'secret' }, savedPath: '/machine' },
  })
  expect(JSON.stringify(exported)).not.toContain('secret')
  expect(JSON.stringify(exported)).not.toContain('/machine')
  expect((exported.preferences as Record<string, unknown>).future).toEqual({
    choice: 'keep',
    credentials: {},
  })
})

it('restores exported group order and pinning while preserving unmentioned groups and project membership', () => {
  const current = {
    ...DEFAULT_PREFERENCES,
    workspace: {
      groups: [
        { id: 'default', name: 'My default' },
        { id: 'local', name: 'Local' },
      ],
      tabs: [{ root: '/local', groupId: 'local' }],
      recent: [],
    },
  }
  const imported = mergeImportedPreferences(
    {
      format: 'gitgt.preferences',
      preferences: {},
      groups: [
        { id: 'team', name: 'Team', pinned: true },
        { id: 'default', name: '', pinned: true },
      ],
    },
    current,
  )
  const workspace = imported.workspace as {
    groups: { id: string; name: string; pinned?: boolean }[]
    tabs: { groupId: string }[]
  }
  expect(workspace.groups.map((group) => group.id)).toEqual(['team', 'default', 'local'])
  expect(workspace.groups[1]).toEqual({ id: 'default', name: '', pinned: true })
  expect(workspace.tabs[0].groupId).toBe('local')
  expect(
    (mergeImportedPreferences({ theme: 'dark' }, current).workspace as { groups: unknown[] })
      .groups,
  ).toEqual(
    (current.workspace as { groups: unknown[] }).groups.map((group) => ({
      ...(group as object),
      pinned: false,
    })),
  )
})

it('counts each nested array or object toward the same transfer depth limit', () => {
  for (const shape of ['array', 'object', 'mixed']) {
    let value: unknown = 'future'
    for (let i = 1; i <= 33; i++) {
      value = shape === 'array' || (shape === 'mixed' && i % 2) ? [value] : { value }
      const input = { ...DEFAULT_PREFERENCES, future: value }
      if (i === 32) {
        expect(mergeImportedPreferences(exportDocument(input), DEFAULT_PREFERENCES).future).toEqual(
          value,
        )
      } else if (i === 33) {
        expect(() => exportDocument(input)).toThrow('nesting is too deep')
        expect(() => mergeImportedPreferences(input, DEFAULT_PREFERENCES)).toThrow(
          'nesting is too deep',
        )
      }
    }
  }
})
