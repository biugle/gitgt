import { releaseNotesLanguages } from '../../src/shared/release-notes.mjs'
export const EMPTY_DOWNLOADS = { version: null, notes: '', date: '', assets: [], local: false }
export function platformFromUserAgent(value) {
  if (/android|iphone|ipad|ipod|cros|mobile/i.test(value)) return null
  if (/linux/i.test(value)) return /arm|aarch64|i[3-6]86|ppc|riscv/i.test(value) ? null : 'linux'
  return /windows/i.test(value)
    ? 'windows'
    : /macintosh|mac os|macintel|macos/i.test(value)
      ? 'macos'
      : null
}
export function classifyAsset(name) {
  let platform, format
  if (/\.dmg$/i.test(name)) {
    platform = 'macos'
    format = 'DMG'
  } else if (/\.app\.zip$/i.test(name)) {
    platform = 'macos'
    format = 'ZIP'
  } else if (/\.(exe|msi)$/i.test(name)) {
    platform = 'windows'
    format = name.split('.').pop().toUpperCase()
  } else if (/\.(AppImage|deb|rpm)$/i.test(name)) {
    platform = 'linux'
    format = /\.appimage$/i.test(name) ? 'AppImage' : name.split('.').pop().toUpperCase()
  } else return null
  const architecture = /universal/i.test(name)
    ? 'Universal'
    : /aarch64|arm64/i.test(name)
      ? 'ARM64'
      : /x86_64|amd64|x64/i.test(name)
        ? 'x64'
        : /i[3-6]86|x86/i.test(name)
          ? 'x86'
          : ''
  return { platform, format, architecture }
}
export function safeDownloadUrl(value, repository) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith(`/${repository}/releases/download/`)
      ? url.href
      : null
  } catch {
    return null
  }
}
export function githubRelease(value, repository) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !value || typeof value !== 'object')
    throw new Error('Invalid release')
  const release = value
  if (
    release.draft ||
    release.prerelease ||
    typeof release.tag_name !== 'string' ||
    !/^v?\d+\.\d+\.\d+(?:\+[\w.-]+)?$/.test(release.tag_name)
  )
    throw new Error('No stable release')
  if (!Array.isArray(release.assets)) throw new Error('Missing release assets')
  const assets = []
  for (const entry of release.assets.slice(0, 100)) {
    if (!entry || typeof entry !== 'object') continue
    const asset = entry
    if (typeof asset.name !== 'string' || asset.name.length > 200) continue
    const type = classifyAsset(asset.name),
      url = safeDownloadUrl(asset.browser_download_url, repository)
    if (
      !type ||
      !url ||
      typeof asset.size !== 'number' ||
      !Number.isSafeInteger(asset.size) ||
      asset.size <= 0
    )
      continue
    const sha256 =
      typeof asset.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(asset.digest)
        ? asset.digest.slice(7)
        : undefined
    assets.push({ name: asset.name, url, size: asset.size, ...type, ...(sha256 ? { sha256 } : {}) })
  }
  const notesByLanguage = releaseNotesLanguages({ notes: release.body })
  return {
    version: release.tag_name.replace(/^v/, ''),
    date: typeof release.published_at === 'string' ? release.published_at : '',
    notes: notesByLanguage.en,
    notesByLanguage,
    assets,
    local: false,
  }
}
export function preferredAsset(manifest, platform) {
  const preferred = { macos: 'DMG', windows: 'EXE', linux: 'AppImage' }
  return (
    manifest.assets.find(
      (asset) => asset.platform === platform && asset.format === preferred[platform],
    ) ?? manifest.assets.find((asset) => asset.platform === platform)
  )
}
export function readManifest(value, repository) {
  if (!value || typeof value !== 'object') throw new Error('Invalid download metadata')
  const raw = value
  if (!raw.version) return { ...EMPTY_DOWNLOADS }
  if (
    typeof raw.version !== 'string' ||
    !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(raw.version) ||
    !Array.isArray(raw.assets)
  )
    throw new Error('Invalid release version')
  const local = raw.local === true
  const assets = []
  for (const candidate of raw.assets.slice(0, 100)) {
    if (!candidate || typeof candidate !== 'object') continue
    const item = candidate
    if (
      typeof item.name !== 'string' ||
      typeof item.url !== 'string' ||
      typeof item.size !== 'number' ||
      !Number.isSafeInteger(item.size) ||
      item.size <= 0
    )
      continue
    const type = classifyAsset(item.name)
    const url =
      local && /^downloads\/[\w.+-]+$/.test(item.url) && !item.url.includes('..')
        ? item.url
        : safeDownloadUrl(item.url, repository)
    if (!type || !url) continue
    assets.push({
      name: item.name,
      url,
      size: item.size,
      ...type,
      ...(typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/.test(item.sha256)
        ? { sha256: item.sha256 }
        : {}),
    })
  }
  const notesByLanguage = releaseNotesLanguages(raw)
  return {
    version: raw.version,
    date: typeof raw.date === 'string' ? raw.date : '',
    notes: notesByLanguage.en,
    notesByLanguage,
    assets,
    local,
  }
}
