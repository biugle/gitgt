import { readdirSync, readFileSync, writeFileSync, statSync, createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { classifyAsset } from '../site/src/downloads.mjs'
import { validVersion } from './versions.mjs'
const directory = process.argv[2],
  version = process.env.VERSION,
  repository = process.env.GITHUB_REPOSITORY
if (!validVersion(version) || !/^[\w.-]+\/[\w.-]+$/.test(repository))
  throw new Error('Invalid release identity')
const assets = []
for (const name of readdirSync(directory)) {
  const type = classifyAsset(name)
  if (!type) continue
  const path = resolve(directory, name),
    hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  assets.push({
    name,
    ...type,
    size: statSync(path).size,
    sha256: hash.digest('hex'),
    url: `https://github.com/${repository}/releases/download/v${version}/${encodeURIComponent(name)}`,
  })
}
// Fail while the release is still a draft, before uploading metadata or promoting latest.
const expected = ['DMG', 'EXE', 'AppImage', 'DEB']
const formats = new Set(assets.map((asset) => asset.format))
if (
  assets.length !== expected.length ||
  expected.some((format) => !formats.has(format)) ||
  assets.some(
    (asset) => !asset.size || (asset.platform === 'linux' && asset.architecture !== 'x64'),
  )
)
  throw new Error('Expected a DMG, an EXE, an x64 AppImage and an amd64 DEB')
writeFileSync(
  'downloads.json',
  JSON.stringify(
    {
      version,
      local: false,
      date: new Date().toISOString(),
      notes: readFileSync('release-notes.en.md', 'utf8'),
      notesByLanguage: {
        en: readFileSync('release-notes.en.md', 'utf8'),
        zh: readFileSync('release-notes.zh.md', 'utf8'),
      },
      assets,
    },
    null,
    2,
  ) + '\n',
)
writeFileSync(
  'SHA256SUMS.txt',
  assets.map((asset) => `${asset.sha256}  ${asset.name}`).join('\n') + '\n',
)
