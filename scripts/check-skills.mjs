import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, relative, posix } from 'node:path'

const root = resolve(import.meta.dirname, '..')

function files(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const path = posix.join(prefix, entry.name)
      if (entry.isSymbolicLink())
        throw new Error(`Skill sources/copies must be regular files: ${path}`)
      return entry.isDirectory() ? files(join(directory, entry.name), path) : [path]
    })
    .sort()
}

function checkLinks(projectRoot, path, text) {
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const link = match[1].replace(/^<|>$/g, '').split('#')[0]
    if (!link || /^[a-z]+:/i.test(link)) continue
    const destination = resolve(dirname(path), link)
    if (relative(projectRoot, destination).startsWith('..'))
      throw new Error(`Project skill link leaves the repository: ${path} → ${link}`)
    readFileSync(destination)
  }
}

export function checkSkills(projectRoot = root) {
  const source = join(projectRoot, '.skillshare/skills')
  const target = join(projectRoot, '.agents/skills')
  const authored = files(source)
  const copied = files(target).filter(
    (path) => !path.split('/').some((part) => part.startsWith('.')),
  )
  if (JSON.stringify(authored) !== JSON.stringify(copied))
    throw new Error('Project skill copies drifted; run pnpm skills:sync and review .agents/skills')
  const names = new Set()
  for (const path of authored) {
    const text = readFileSync(join(source, path))
    if (!text.equals(readFileSync(join(target, path))))
      throw new Error(
        `Skill copy drifted: ${path}; edit .skillshare/skills and run pnpm skills:sync`,
      )
    if (!path.endsWith('.md')) continue
    const markdown = text.toString('utf8')
    checkLinks(projectRoot, join(source, path), markdown)
    if (!path.endsWith('/SKILL.md')) continue
    const name = markdown.match(/^name: ([a-z0-9-]+)$/m)?.[1]
    const description = markdown.match(/^description: (.+)$/m)?.[1]
    if (
      !name ||
      name !== posix.dirname(path) ||
      name.length > 64 ||
      !description ||
      names.has(name)
    )
      throw new Error(`Invalid or duplicate skill metadata: ${path}`)
    names.add(name)
  }
  if (!names.size) throw new Error('No project skills found')
  console.log(
    `${names.size} project skills: metadata, local links and synchronized Codex copies passed`,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) checkSkills()
