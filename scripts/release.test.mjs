import { test } from 'node:test'
import assert from 'node:assert/strict'
import { composeNotes } from './release-notes.mjs'
import { makeManifest } from './updater-manifest.mjs'
import { consumeSummary, mergeRecords } from './archive-release.mjs'
import { compareVersions, validVersion } from './versions.mjs'
import { shouldMakeLatest } from './select-release-latest.mjs'
import { selectReleaseNotes } from '../src/shared/release-notes.mjs'

test('latest selection handles the first release and cannot promote a slower older version', () => {
  assert(shouldMakeLatest('0.1.0', []))
  assert(shouldMakeLatest('0.1.1', ['v0.1.0', 'v0.2.0-beta.1']))
  assert(shouldMakeLatest('0.1.1', ['v0.1.1']))
  assert(!shouldMakeLatest('0.1.0', ['v0.1.1']))
  assert(!shouldMakeLatest('0.2.0', ['v0.10.0']))
  assert.throws(() => shouldMakeLatest('0.2.0-beta.1', []))
})
test('release notes retain human notes and actual commits', () => {
  assert.equal(
    composeNotes('# Unreleased\n\n- A change\n', ['fix: real change (abc)']),
    '- A change\n\n- fix: real change (abc)',
  )
})
test('release notes exclude the automatic archive commit before measuring the full copy', () => {
  assert.equal(
    composeNotes('# Unreleased\n\n- A change\n', [
      'feat: user change (abc)',
      'docs(release): archive v0.1.10 (def)',
      'fix: another user change (ghi)',
    ]),
    '- A change\n\n- feat: user change (abc)\n- fix: another user change (ghi)',
  )
})
test('updates are versioned and signed for every supported desktop architecture', () => {
  const args = {
    files: ['Box.app.tar.gz', 'Box_1.0.0_x64-setup.exe'],
    signature: () => 'signed',
    repository: 'owner/box',
    version: '1.0.0',
    notes: 'This release',
  }
  const manifest = makeManifest(args)
  assert.deepEqual(Object.keys(manifest.platforms).sort(), [
    'darwin-aarch64',
    'darwin-x86_64',
    'windows-x86_64',
  ])
  assert.equal(manifest.platforms['darwin-aarch64'].signature, 'signed')
  assert.match(manifest.platforms['windows-x86_64'].url, /releases\/download\/v1\.0\.0\//)
  assert.throws(() => makeManifest({ ...args, signature: () => '' }))
  assert.throws(() => makeManifest({ ...args, files: args.files.slice(1) }))
  const bilingual = makeManifest({
    ...args,
    notesByLanguage: { en: 'English notes', zh: '中文日志' },
  })
  assert.equal(selectReleaseNotes({ notes: bilingual.notes }, 'zh-CN'), '中文日志')
  assert.equal(selectReleaseNotes({ notes: bilingual.notes }, 'zh-TW'), '中文日志')
  assert.equal(selectReleaseNotes({ notes: bilingual.notes }, 'ja'), 'English notes')
})
test('archival preserves concurrently published versions and fresh unreleased notes', () => {
  const newer = { version: '0.2.0', notes: 'newer' },
    older = { version: '0.1.0', notes: 'curated' }
  const incoming = { version: '0.1.1', notes: 'just published' }
  assert.deepEqual(mergeRecords([newer, older], [incoming, { ...older, notes: 'stale' }]), [
    newer,
    incoming,
    older,
  ])
  assert.equal(
    consumeSummary('# Unreleased\n\n- released\n\n- future\n', '# Unreleased\n\n- released\n'),
    '# Unreleased\n\n- future\n',
  )
})
test('semantic versions order stable and numeric prereleases without treating build metadata as an update', () => {
  assert(validVersion('1.2.3-beta.2+build.7'))
  assert(!validVersion('1.2.3-beta.02'))
  assert(compareVersions('1.2.3', '1.2.3-beta.10') > 0)
  assert(compareVersions('1.2.3-beta.10', '1.2.3-beta.2') > 0)
  assert.equal(compareVersions('1.2.3+build.1', '1.2.3+build.2'), 0)
})
