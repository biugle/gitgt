import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateReleaseVersion } from './prepare-release.mjs'
test('release preparation refuses reused tags and semantic downgrades', () => {
  assert.doesNotThrow(() => validateReleaseVersion('0.2.0', '0.1.0', ['v0.1.0']))
  assert.doesNotThrow(() => validateReleaseVersion('0.1.0', '0.1.0', []))
  assert.throws(() => validateReleaseVersion('0.1.0', '0.2.0', []))
  assert.throws(() => validateReleaseVersion('0.2.0', '0.1.0', ['v0.2.0']))
  assert.throws(() => validateReleaseVersion('bad', '0.1.0', []))
})
