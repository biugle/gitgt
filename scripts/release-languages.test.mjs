import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  releaseNotesLanguages,
  selectReleaseNotes,
  bilingualReleaseBody,
} from '../src/shared/release-notes.mjs'
import { githubRelease, readManifest } from '../site/src/downloads.mjs'
import { mergeRecords } from './archive-release.mjs'
import { releaseDescription } from './release-notes.mjs'

test('both Chinese locales share Chinese notes and every other locale uses English', () => {
  const value = { notes: 'Legacy', notesByLanguage: { zh: '中文日志', en: 'English notes' } }
  for (const locale of ['zh-CN', 'zh-TW', 'zh-Hant'])
    assert.equal(selectReleaseNotes(value, locale), '中文日志')
  for (const locale of ['en', 'ja', 'ko', 'ru', 'fr', 'es'])
    assert.equal(selectReleaseNotes(value, locale), 'English notes')
  assert.equal(selectReleaseNotes({ notes: 'Legacy English' }, 'zh-TW'), 'Legacy English')
  assert.deepEqual(releaseNotesLanguages({ notesByLanguage: { en: false, zh: {} } }), {
    en: '',
    zh: '',
  })
  assert.equal(releaseNotesLanguages({ notes: 'x'.repeat(20000) }).en.length, 16000)
})

test('GitHub and download metadata preserve independent notes without cross-language headings', () => {
  const notesByLanguage = { zh: '- 中文日志', en: '- English notes' }
  const body = bilingualReleaseBody(notesByLanguage)
  const github = githubRelease({ tag_name: 'v1.0.0', assets: [], body }, 'owner/repo')
  assert.equal(selectReleaseNotes(github, 'zh-TW'), notesByLanguage.zh)
  assert.equal(selectReleaseNotes(github, 'fr'), notesByLanguage.en)
  const metadata = readManifest(
    { version: '1.0.0', assets: [], notes: 'legacy', notesByLanguage },
    'owner/repo',
  )
  assert.deepEqual(metadata.notesByLanguage, notesByLanguage)
  assert.equal(
    selectReleaseNotes({ notes: body.replaceAll('\n', '\r\n') }, 'zh-CN'),
    notesByLanguage.zh,
  )
})

test('archiving a legacy record retains authored Chinese notes and future fields', () => {
  const record = {
    version: '0.1.0',
    notes: 'English',
    future: 42,
    notesByLanguage: { en: 'English', zh: '中文' },
  }
  assert.deepEqual(mergeRecords([record], [{ version: '0.1.0', notes: 'English' }]), [record])
})

test('release pages explain both Linux installers without changing either language of update notes', () => {
  for (const notes of [
    { en: '- English notes', zh: '- 中文日志' },
    { en: '# Changes\n\n- Fix a file', zh: '# 改动\n\n- 修复文件' },
  ]) {
    const body = releaseDescription(notes)
    assert.match(body, /AppImage · x64/)
    assert.match(body, /DEB · amd64/)
    assert.match(body, /SHA256SUMS\.txt/)
    assert.match(body, /manual updates on Linux/)
    assert.deepEqual(releaseNotesLanguages({ notes: body }), notes)
  }
})
