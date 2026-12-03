import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { validVersion } from './versions.mjs'
import { bilingualReleaseBody } from '../src/shared/release-notes.mjs'
export function makeManifest({ files, signature, repository, version, notes, notesByLanguage }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !validVersion(version))
    throw new Error('Invalid release identity')
  const find = (expression) => {
    const matches = files.filter((name) => expression.test(name))
    if (matches.length !== 1)
      throw new Error(`Expected exactly one updater artifact for ${expression}`)
    const name = matches[0],
      sig = signature(name + '.sig').trim()
    if (!sig) throw new Error(`Missing signature for ${name}`)
    return {
      signature: sig,
      url: `https://github.com/${repository}/releases/download/v${version}/${encodeURIComponent(name)}`,
    }
  }
  const mac = find(/\.app\.tar\.gz$/),
    windows = find(/-setup\.exe$/i),
    linux = find(/\.AppImage$/)
  return {
    version,
    // Body-only updater clients retain both variants as well as rawJson clients.
    notes: notesByLanguage ? bilingualReleaseBody(notesByLanguage) : notes,
    ...(notesByLanguage ? { notesByLanguage } : {}),
    pub_date: new Date().toISOString(),
    platforms: {
      'darwin-aarch64': mac,
      'darwin-x86_64': mac,
      'windows-x86_64': windows,
      'linux-x86_64': linux,
    },
  }
}
if (process.argv[1]?.endsWith('updater-manifest.mjs')) {
  const directory = process.argv[2],
    repository = process.env.GITHUB_REPOSITORY,
    version = process.env.VERSION
  const manifest = makeManifest({
    files: readdirSync(directory),
    signature: (name) => readFileSync(resolve(directory, name), 'utf8'),
    repository,
    version,
    notes: readFileSync('release-notes.en.md', 'utf8'),
    notesByLanguage: {
      en: readFileSync('release-notes.en.md', 'utf8'),
      zh: readFileSync('release-notes.zh.md', 'utf8'),
    },
  })
  writeFileSync('latest.json', JSON.stringify(manifest, null, 2) + '\n')
}
