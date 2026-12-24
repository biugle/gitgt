import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateConfig } from './configure.mjs'
const config = JSON.parse(readFileSync(new URL('../app.config.json', import.meta.url)))
test('configuration refuses incomplete secure updates and command-like identities', () => {
  assert.equal(validateConfig(structuredClone(config)).name, config.name)
  assert.throws(() => validateConfig({ ...config, repository: 'user/repo;echo' }))
  assert.throws(() => validateConfig({ ...config, aoraRepository: 'https://example.org' }))
  assert.throws(() => validateConfig({ ...config, identifier: 'invalid' }))
  assert.throws(() => validateConfig({ ...config, updates: { enabled: true, publicKey: '' } }))
})
test('typography requires valid independent UI and code defaults and a local fallback', () => {
  for (const appearance of [
    { ...config.appearance, defaultFontFamily: 'missing' },
    { ...config.appearance, defaultUiFontSize: 24 },
    { ...config.appearance, uiFontSizes: [13, 24] },
    { ...config.appearance, fontWeights: [700] },
    {
      ...config.appearance,
      fontFamilies: config.appearance.fontFamilies.filter((font) => font.id !== 'system'),
    },
  ])
    assert.throws(() => validateConfig({ ...config, appearance }))
})
