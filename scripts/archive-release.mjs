import { readFileSync, writeFileSync } from 'node:fs'
import { compareVersions } from './versions.mjs'
export function mergeRecords(existing, incoming) {
  const records = new Map(existing.map((record) => [record.version, record]))
  incoming.forEach((record, index) => {
    if (index === 0 || !records.has(record.version)) records.set(record.version, record)
  })
  return [...records.values()].sort((a, b) => compareVersions(b.version, a.version))
}
export function consumeSummary(current, fragment) {
  const consumed = fragment.replace(/^#.*\n/, '').trim()
  return consumed && current.includes(consumed)
    ? current.replace(consumed, '').trimEnd() + '\n'
    : current
}
if (process.argv[1]?.endsWith('archive-release.mjs')) {
  const current = readFileSync('changes/unreleased.md', 'utf8')
  writeFileSync(
    'changes/unreleased.md',
    consumeSummary(current, readFileSync(process.argv[2], 'utf8')),
  )
  const existing = JSON.parse(readFileSync('changes/releases.json', 'utf8'))
  const incoming = JSON.parse(readFileSync(process.argv[3], 'utf8'))
  const records = mergeRecords(existing, incoming)
  writeFileSync('changes/releases.json', JSON.stringify(records, null, 2) + '\n')
  writeFileSync(
    'CHANGELOG.md',
    '# Changelog\n\n' +
      records.map((record) => `## ${record.version}\n\n${record.notes}`).join('\n\n') +
      '\n',
  )
}
