import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { compareVersions, validVersion } from './versions.mjs'
import { prepareReleaseNotes } from './release-notes.mjs'
const root = resolve(import.meta.dirname, '..')
export function validateReleaseVersion(version, current, tags) {
  if (!validVersion(version) || compareVersions(version, current) < 0)
    throw new Error('Choose a valid version that does not downgrade the product')
  if (tags.includes(`v${version}`))
    throw new Error('That release tag already exists; publish a new version')
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(import.meta.dirname, 'prepare-release.mjs')
) {
  const version = (process.argv[2] || '').replace(/^v/, '')
  const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  if (resolve(git(['rev-parse', '--show-toplevel'])) !== root)
    throw new Error('Initialize GitGT as its own Git repository first')
  const config = JSON.parse(readFileSync(resolve(root, 'app.config.json'), 'utf8'))
  const tags = git(['tag', '--merged', 'HEAD', '--list', 'v*']).split('\n').filter(Boolean)
  validateReleaseVersion(
    version,
    config.version,
    git(['tag', '--list', 'v*']).split('\n').filter(Boolean),
  )
  if (
    !readFileSync(resolve(root, 'changes/unreleased.zh.md'), 'utf8')
      .replace(/^#.*\n/, '')
      .trim()
  )
    throw new Error(
      'Write Chinese release notes in changes/unreleased.zh.md before preparing a release',
    )
  const previous = tags
    .filter((tag) => validVersion(tag.slice(1)) && compareVersions(tag, version) < 0)
    .sort((a, b) => compareVersions(b, a))[0]
  const commits = git([
    'log',
    '--no-merges',
    '--format=%s (%h)',
    previous ? previous + '..HEAD' : 'HEAD',
  ])
    .split('\n')
    .filter(Boolean)
  const path = resolve(root, 'changes/unreleased.md')
  let notes = readFileSync(path, 'utf8')
  if (!notes.replace(/^#.*\n/, '').trim()) {
    if (!commits.length) throw new Error('No changelog or new commits to publish')
    notes = '# Unreleased\n\n' + commits.map((commit) => '- ' + commit).join('\n') + '\n'
    writeFileSync(path, notes)
  }
  const chineseNotes = readFileSync(resolve(root, 'changes/unreleased.zh.md'), 'utf8')
  prepareReleaseNotes(notes, chineseNotes, commits)
  execFileSync(process.execPath, [resolve(root, 'scripts/configure.mjs'), '--version', version], {
    cwd: root,
    stdio: 'inherit',
  })
  console.log(
    `Prepared ${version}. Review changes, run pnpm verify, then commit and push the v${version} tag when ready.`,
  )
}
