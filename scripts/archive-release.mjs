import { isMain } from './is-main.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { compareVersions } from './versions.mjs'
import { writeReleaseHistory } from './release-history.mjs'
export function mergeRecords(existing, incoming) {
  const records = new Map(existing.map((record) => [record.version, record]))
  incoming.forEach((record, index) => {
    if (index === 0 || !records.has(record.version)) {
      const previous = records.get(record.version)
      records.set(record.version, {
        ...previous,
        ...record,
        ...(!record.notesByLanguage && previous?.notes === record.notes && previous.notesByLanguage
          ? { notesByLanguage: previous.notesByLanguage }
          : {}),
      })
    }
  })
  return [...records.values()].sort((a, b) => compareVersions(b.version, a.version))
}
export function consumeSummary(current, fragment) {
  const consumed = fragment.replace(/^#.*\n/, '').trim()
  const index = consumed ? current.indexOf(consumed) : -1
  if (index < 0) return current
  const before = current.slice(0, index).trimEnd()
  const after = current.slice(index + consumed.length).replace(/^\n+/, '')
  return before + (after ? '\n\n' + after.trimEnd() : '') + '\n'
}
if (isMain(import.meta)) {
  const current = readFileSync('changes/unreleased.md', 'utf8')
  writeFileSync(
    'changes/unreleased.md',
    consumeSummary(current, readFileSync(process.argv[2], 'utf8')),
  )
  const existing = JSON.parse(readFileSync('changes/releases.json', 'utf8'))
  const incoming = JSON.parse(readFileSync(process.argv[3], 'utf8'))
  const records = mergeRecords(existing, incoming)
  if (process.argv[4])
    writeFileSync(
      'changes/unreleased.zh.md',
      consumeSummary(
        readFileSync('changes/unreleased.zh.md', 'utf8'),
        readFileSync(process.argv[4], 'utf8'),
      ),
    )
  writeReleaseHistory(records)
}
