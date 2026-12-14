import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateReleaseVersion } from './prepare-release.mjs'
import { prepareReleaseNotes } from './release-notes.mjs'

test('release preparation refuses reused tags and semantic downgrades', () => {
  assert.doesNotThrow(() => validateReleaseVersion('0.2.0', '0.1.0', ['v0.1.0']))
  assert.doesNotThrow(() => validateReleaseVersion('0.1.0', '0.1.0', []))
  assert.throws(() => validateReleaseVersion('0.1.0', '0.2.0', []))
  assert.throws(() => validateReleaseVersion('0.2.0', '0.1.0', ['v0.2.0']))
  assert.throws(() => validateReleaseVersion('bad', '0.1.0', []))
})

test('release preparation reserves room for the release commit before tagging', () => {
  const prepared = prepareReleaseNotes('x'.repeat(15000), '# Unreleased\n\n- 中文变更', [
    'feat: current change (abc)',
    'docs(release): archive v0.1.10 (def)',
  ])
  assert.equal(prepared.englishNotes.length, 15000 + '\n\n- feat: current change (abc)'.length)
  assert.throws(
    () => prepareReleaseNotes('x'.repeat(15500), '- 中文变更', ['feat: change (abc)']),
    /15488-character limit/,
  )
  assert.throws(() => prepareReleaseNotes('English', 'x'.repeat(16001), []), /Chinese: 16001/)
})

test('automatic archive commits are removed before the note-length reserve is checked', () => {
  const archiveCommit = 'docs(release): archive v0.1.10 (' + 'x'.repeat(256) + ')'
  assert.doesNotThrow(() =>
    prepareReleaseNotes('x'.repeat(15488), '# 未发布\n\n- 中文说明', [archiveCommit]),
  )
  assert.throws(
    () => prepareReleaseNotes('x'.repeat(15488), '- 中文说明', ['feat: real change (abc)']),
    /15488-character limit/,
  )
})
