import { readManifest } from '../site/src/downloads.mjs'
import { validVersion } from './versions.mjs'

export function publicReleaseUrl(repository, file, tag) {
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
    repository.split('/').some((part) => ['.', '..'].includes(part))
  )
    throw new Error('Invalid public repository')
  if (
    ![
      'downloads.json',
      'latest.json',
      'releases.json',
      'release-fragment.md',
      'release-fragment.zh.md',
      'release-notes.en.md',
      'release-notes.zh.md',
      'SHA256SUMS.txt',
    ].includes(file)
  )
    throw new Error('Invalid release metadata file')
  if (tag && !validVersion(tag.replace(/^v/, ''))) throw new Error('Invalid release tag')
  return `https://github.com/${repository}/releases/${tag ? `download/${tag}` : 'latest/download'}/${file}`
}

export async function readPublicText(url, signal, maximumBytes = 512 * 1024) {
  const response = await fetch(url, { signal, credentials: 'omit', cache: 'no-store' })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error(`Release request failed: ${response.status}`)
  }
  const reader = response.body.getReader(),
    chunks = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maximumBytes) throw new Error('Release metadata exceeds the size limit')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

export async function publicDownloads(repository, signal) {
  const manifest = readManifest(
    JSON.parse(await readPublicText(publicReleaseUrl(repository, 'downloads.json'), signal)),
    repository,
  )
  if (
    !manifest.version ||
    !validVersion(manifest.version) ||
    manifest.local ||
    manifest.version.split('+')[0].includes('-') ||
    !manifest.assets.length
  )
    throw new Error('Missing stable downloads')
  return manifest
}
