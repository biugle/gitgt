import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { dirname, join, posix, resolve } from 'node:path'
import { checkSkills } from './check-skills.mjs'

const root = resolve(import.meta.dirname, '..')

function copyHashes(directory, prefix = '') {
  if (!existsSync(directory)) return {}
  const entries = readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (['.skillshare-manifest.json', '.skillshare-meta.json'].includes(entry.name)) return []
    const path = posix.join(prefix, entry.name)
    if (entry.isSymbolicLink())
      throw new Error(`Refuse to synchronize a linked skill target: ${path}`)
    if (entry.isDirectory()) return Object.entries(copyHashes(join(directory, entry.name), path))
    return [
      [
        path,
        createHash('sha256')
          .update(readFileSync(join(directory, entry.name)))
          .digest('hex'),
      ],
    ]
  })
  return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)))
}

export function syncSkills(projectRoot = root) {
  const baselinePath = join(projectRoot, '.skillshare/codex-manifest.json')
  const manifestPath = join(projectRoot, '.agents/skills/.skillshare-manifest.json')
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  if (!baseline.files || !Object.keys(baseline.files).length)
    throw new Error('The portable skill copy baseline is missing; restore the reviewed baseline')
  for (const path of ['.agents/skills', '.claude/skills', '.cursor/skills']) {
    const local = copyHashes(join(projectRoot, path))
    if (Object.keys(local).length && JSON.stringify(local) !== JSON.stringify(baseline.files))
      throw new Error(
        `Skill target contains local edits: ${path}. Move intended edits to .skillshare/skills and reconcile the target before syncing. No target contents were changed.`,
      )
  }
  const current = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, 'utf8'))
    : { managed: {} }
  mkdirSync(dirname(manifestPath), { recursive: true })
  // Seed tracked copy identities so a fresh checkout is managed without forcing local edits.
  writeFileSync(
    manifestPath,
    JSON.stringify({ ...current, managed: { ...baseline.managed, ...current.managed } }, null, 2) +
      '\n',
  )
  const result = spawnSync('skillshare', ['sync', '-p'], { cwd: projectRoot, stdio: 'inherit' })
  if (result.error)
    throw new Error('Install the optional Skillshare CLI before running pnpm skills:sync', {
      cause: result.error,
    })
  if (result.status !== 0)
    throw new Error('Skillshare sync failed; inspect its output before retrying')
  checkSkills(projectRoot)
  const synced = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const managed = Object.fromEntries(
    Object.entries(synced.managed).sort(([a], [b]) => a.localeCompare(b)),
  )
  // Only portable content identities are shared; machine times stay in the ignored local manifest.
  const files = copyHashes(join(projectRoot, '.agents/skills'))
  writeFileSync(baselinePath, JSON.stringify({ managed, files }, null, 2) + '\n')
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) syncSkills()
