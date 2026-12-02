import { expect, it } from 'vitest'
import { normalizePreferences } from '../lib/settings'
import { normalizeSavedSearches, SAVED_SEARCH_LIMITS } from './saved-searches'
it('bounds and deduplicates saved searches while retaining future preference fields', () => {
  expect(
    normalizeSavedSearches(['  fix  ', 'fix', null, 'line\nnext', '界'.repeat(172), 'release']),
  ).toEqual(['fix', 'release'])
  expect(normalizeSavedSearches(Array.from({ length: 50 }, (_, i) => String(i)))).toHaveLength(
    SAVED_SEARCH_LIMITS.templates,
  )
  expect(normalizePreferences({ gitSearchTemplates: [' fix ', 'fix'], future: 1 })).toMatchObject({
    gitSearchTemplates: ['fix'],
    future: 1,
  })
})
