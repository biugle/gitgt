import { isMain } from './is-main.mjs'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { compareVersions, validVersion } from './versions.mjs'
import { bilingualReleaseBody } from '../src/shared/release-notes.mjs'
import { writeReleaseHistory } from './release-history.mjs'
export const RELEASE_NOTES_LIMIT = 16000
export const RELEASE_NOTES_PREPARATION_RESERVE = 512

export function releaseDescription(notes) {
  return (
    bilingualReleaseBody(notes) +
    '\n\n## Linux 安装包 / Linux packages\n\n' +
    '| 格式 / Format | 适用场景 / Choose this for |\n' +
    '| --- | --- |\n' +
    '| AppImage · x64 | 跨发行版便携运行；添加执行权限后打开。包含较多运行依赖，因此体积较大。 / Portable use across distributions; make executable before opening. Bundled runtime dependencies make it larger. |\n' +
    '| DEB · amd64 | Ubuntu、Debian 等系统安装；依赖由系统包管理器安装。 / Installation on Ubuntu, Debian and compatible systems; dependencies are installed by the system package manager. |\n\n' +
    '两个包均在本页 Assets 中，使用系统 Git，Linux 继续手动更新。SHA-256 见 `SHA256SUMS.txt`。\n\n' +
    'Both packages are in Assets below, use system Git and continue to require manual updates on Linux. Check `SHA256SUMS.txt` before installing.'
  )
}

export function readReleaseHistory(root = '.') {
  const path = resolve(root, 'changes/releases.json')
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : []
}

// A tag can survive a failed verification without ever reaching users.
export function previousReleaseTag(version, mergedTags, releases) {
  const published = new Set(releases.map((release) => 'v' + release.version))
  return mergedTags
    .filter(
      (tag) =>
        published.has(tag) && validVersion(tag.slice(1)) && compareVersions(tag, version) < 0,
    )
    .sort((a, b) => compareVersions(b, a))[0]
}

export function composeNotes(summary, commits) {
  const lines = summary.replace(/^#.*\n/, '').trim()
  const commitNotes = commits
    .filter((commit) => !commit.startsWith('docs(release): archive '))
    .map((commit) => '- ' + commit)
    .join('\n')
  return [lines, commitNotes].filter(Boolean).join('\n\n')
}

export function assertReleaseNotesFit(englishNotes, chineseNotes, reserve = 0) {
  const available = RELEASE_NOTES_LIMIT - reserve
  const oversized = [
    ['English', englishNotes.length],
    ['Chinese', chineseNotes.length],
  ].filter(([, length]) => length > available)
  if (oversized.length) {
    const details = oversized.map(([language, length]) => language + ': ' + length).join(', ')
    throw new Error(
      'Release notes exceed the ' +
        available +
        '-character limit (' +
        details +
        '). Shorten changes/unreleased.md or changes/unreleased.zh.md before tagging.',
    )
  }
}

export function prepareReleaseNotes(englishSummary, chineseSummary, commits) {
  const englishNotes = composeNotes(englishSummary, commits)
  const chineseNotes = composeNotes(chineseSummary, [])
  assertReleaseNotesFit(englishNotes, chineseNotes, RELEASE_NOTES_PREPARATION_RESERVE)
  return { englishNotes, chineseNotes }
}
export function releaseNotes(version, output = 'release-notes.md') {
  if (!validVersion(version)) throw new Error('Invalid release version')
  const summary = readFileSync('changes/unreleased.md', 'utf8')
  const chineseSummary = readFileSync('changes/unreleased.zh.md', 'utf8')
  const chineseNotes = composeNotes(chineseSummary, [])
  if (!chineseNotes) throw new Error('Write Chinese release notes in changes/unreleased.zh.md')
  const sourceRef = process.env.RELEASE_SOURCE_SHA || 'HEAD'
  const sourceSha = execFileSync('git', ['rev-parse', sourceRef + '^{commit}'], {
    encoding: 'utf8',
  }).trim()
  const tags = execFileSync('git', ['tag', '--merged', sourceSha, '--list', 'v*'], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
  const releases = readReleaseHistory()
  const previous = previousReleaseTag(version, tags, releases)
  const commits = execFileSync(
    'git',
    ['log', '--no-merges', '--format=%s (%h)', previous ? previous + '..' + sourceSha : sourceSha],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .filter(Boolean)
  const notes = composeNotes(summary, commits)
  if (!notes) throw new Error('Release notes are empty')
  assertReleaseNotesFit(notes, chineseNotes)
  const records = [
    {
      version,
      sha: sourceSha,
      date: new Date().toISOString(),
      notes,
      notesByLanguage: { en: notes, zh: chineseNotes },
    },
    ...releases.filter((record) => record.version !== version),
  ]
  writeFileSync(output, releaseDescription({ en: notes, zh: chineseNotes }) + '\n')
  writeFileSync('release-notes.en.md', notes + '\n')
  writeFileSync('release-notes.zh.md', chineseNotes + '\n')
  writeFileSync('release-fragment.md', summary)
  writeFileSync('release-fragment.zh.md', chineseSummary)
  writeReleaseHistory(records)
}
if (isMain(import.meta)) releaseNotes((process.argv[2] || '').replace(/^v/, ''), process.argv[3])
