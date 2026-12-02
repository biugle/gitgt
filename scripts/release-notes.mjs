import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { compareVersions, validVersion } from './versions.mjs'
export function composeNotes(summary, commits) {
  const lines = summary.replace(/^#.*\n/, '').trim()
  return [lines, commits.length ? commits.map((commit) => `- ${commit}`).join('\n') : '']
    .filter(Boolean)
    .join('\n\n')
}
export function releaseNotes(version, output = 'release-notes.md') {
  if (!validVersion(version)) throw new Error('Invalid release version')
  const summary = readFileSync('changes/unreleased.md', 'utf8')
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
  const releases = existsSync('changes/releases.json')
    ? JSON.parse(readFileSync('changes/releases.json', 'utf8'))
    : []
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const records = [
    { version, sha, date: new Date().toISOString(), notes },
    ...releases.filter((record) => record.version !== version),
  ]
  writeFileSync(output, notes + '\n')
  writeFileSync('release-fragment.md', summary)
  writeFileSync('changes/releases.json', JSON.stringify(records, null, 2) + '\n')
  writeFileSync(
    'CHANGELOG.md',
    '# Changelog\n\n' +
      records.map((record) => `## ${record.version}\n\n${record.notes}`).join('\n\n') +
      '\n',
  )
}
if (process.argv[1]?.endsWith('release-notes.mjs'))
  releaseNotes((process.argv[2] || '').replace(/^v/, ''), process.argv[3])
