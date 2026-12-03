import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { compareVersions, validVersion } from './versions.mjs'
import { bilingualReleaseBody } from '../src/shared/release-notes.mjs'
import { writeReleaseHistory } from './release-history.mjs'
export function composeNotes(summary, commits) {
  const lines = summary.replace(/^#.*\n/, '').trim()
  return [lines, commits.length ? commits.map((commit) => `- ${commit}`).join('\n') : '']
    .filter(Boolean)
    .filter((commit) => !commit.startsWith('docs(release): archive '))
    .join('\n\n')
}
export function releaseNotes(version, output = 'release-notes.md') {
  if (!validVersion(version)) throw new Error('Invalid release version')
  const summary = readFileSync('changes/unreleased.md', 'utf8')
  const chineseSummary = readFileSync('changes/unreleased.zh.md', 'utf8')
  const chineseNotes = composeNotes(chineseSummary, [])
  if (!chineseNotes) throw new Error('Write Chinese release notes in changes/unreleased.zh.md')
  const tags = execFileSync('git', ['tag', '--merged', 'HEAD', '--list', 'v*'], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
  const previous = tags
    .filter((tag) => validVersion(tag.slice(1)) && compareVersions(tag, version) < 0)
    .sort((a, b) => compareVersions(b, a))[0]
  const commits = execFileSync(
    'git',
    ['log', '--no-merges', '--format=%s (%h)', previous ? `${previous}..HEAD` : 'HEAD'],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .filter(Boolean)
  const notes = composeNotes(summary, commits)
  if (!notes) throw new Error('Release notes are empty')
  if (notes.length > 16000 || chineseNotes.length > 16000)
    throw new Error('Keep each language release summary within 16000 characters')
  const releases = existsSync('changes/releases.json')
    ? JSON.parse(readFileSync('changes/releases.json', 'utf8'))
    : []
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const records = [
    {
      version,
      sha,
      date: new Date().toISOString(),
      notes,
      notesByLanguage: { en: notes, zh: chineseNotes },
    },
    ...releases.filter((record) => record.version !== version),
  ]
  writeFileSync(output, bilingualReleaseBody({ en: notes, zh: chineseNotes }) + '\n')
  writeFileSync('release-notes.en.md', notes + '\n')
  writeFileSync('release-notes.zh.md', chineseNotes + '\n')
  writeFileSync('release-fragment.md', summary)
  writeFileSync('release-fragment.zh.md', chineseSummary)
  writeReleaseHistory(records)
}
if (process.argv[1]?.endsWith('release-notes.mjs'))
  releaseNotes((process.argv[2] || '').replace(/^v/, ''), process.argv[3])
