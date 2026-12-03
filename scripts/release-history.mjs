import { writeFileSync } from 'node:fs'
import { selectReleaseNotes } from '../src/shared/release-notes.mjs'

export function releaseHistoryMarkdown(records, language) {
  return (
    `# ${language === 'zh' ? '更新日志' : 'Changelog'}\n\n` +
    records
      .map((record) => `## ${record.version}\n\n${selectReleaseNotes(record, language)}`)
      .join('\n\n') +
    '\n'
  )
}
export function writeReleaseHistory(records) {
  writeFileSync('changes/releases.json', JSON.stringify(records, null, 2) + '\n')
  for (const language of ['en', 'zh']) {
    const markdown = releaseHistoryMarkdown(records, language)
    writeFileSync(`CHANGELOG.${language}.md`, markdown)
    if (language === 'en') writeFileSync('CHANGELOG.md', markdown)
  }
}
