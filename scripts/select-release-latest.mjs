import { isMain } from './is-main.mjs'
import { readFileSync, statSync } from 'node:fs'
import { validVersion, compareVersions } from './versions.mjs'

export function shouldMakeLatest(version, publishedTags) {
  if (!validVersion(version) || version.split('+')[0].includes('-'))
    throw new Error('Latest must be a valid stable version')
  return !publishedTags.some((tag) => {
    const candidate = tag.replace(/^v/, '')
    return (
      validVersion(candidate) &&
      !candidate.split('+')[0].includes('-') &&
      compareVersions(candidate, version) > 0
    )
  })
}

if (isMain(import.meta)) {
  const path = process.argv[3]
  if (statSync(path).size > 512 * 1024) throw new Error('Published tag list is too large')
  console.log(shouldMakeLatest(process.argv[2], readFileSync(path, 'utf8').split(/\r?\n/)))
}
