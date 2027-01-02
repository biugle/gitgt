import { readFileSync } from 'node:fs'
import { publicReleaseUrl, readPublicText } from './public-release.mjs'
import { selectReleaseNotes } from '../src/shared/release-notes.mjs'

const repository = process.env.GITHUB_REPOSITORY,
  version = process.env.VERSION
const expectedUpdate = JSON.parse(readFileSync('latest.json', 'utf8'))
const expectedDownloads = JSON.parse(readFileSync('downloads.json', 'utf8'))
const tag = `v${version}`
async function retry(action) {
  let failure
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 15000)
    try {
      return await action(controller.signal)
    } catch (error) {
      failure = error
    } finally {
      clearTimeout(timeout)
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  throw failure
}
const metadata = (file) =>
  retry((signal) => readPublicText(publicReleaseUrl(repository, file, tag), signal))
const update = JSON.parse(await metadata('latest.json'))
const downloads = JSON.parse(await metadata('downloads.json'))
if (
  JSON.stringify(update) !== JSON.stringify(expectedUpdate) ||
  JSON.stringify(downloads) !== JSON.stringify(expectedDownloads)
)
  throw new Error('Public release metadata does not match verified artifacts')
if (
  update.version !== version ||
  downloads.version !== version ||
  downloads.assets.length !== 4 ||
  !['DMG', 'EXE', 'AppImage', 'DEB'].every((format) =>
    downloads.assets.some((asset) => asset.format === format),
  )
)
  throw new Error('Public downloads must contain macOS, Windows and both Linux packages')
for (const language of ['en', 'zh']) {
  const notes = await metadata(`release-notes.${language}.md`)
  if (
    !notes.trim() ||
    notes.includes('\ufffd') ||
    notes.trim() !== update.notesByLanguage?.[language]?.trim() ||
    notes.trim() !== downloads.notesByLanguage?.[language]?.trim()
  )
    throw new Error(`Invalid published ${language} notes`)
  if (
    selectReleaseNotes({ notes: update.notes }, language === 'zh' ? 'zh-TW' : 'fr') !== notes.trim()
  )
    throw new Error('Body-only updater language selection failed')
}
if ((await metadata('SHA256SUMS.txt')).trim() !== readFileSync('SHA256SUMS.txt', 'utf8').trim())
  throw new Error('Public checksums differ')
const urls = new Set([
  ...downloads.assets.map((asset) => asset.url),
  ...Object.values(update.platforms).map((platform) => platform.url),
])
for (const url of urls) {
  if (!url.startsWith(`https://github.com/${repository}/releases/download/${tag}/`))
    throw new Error('Unexpected artifact URL')
  await retry(async (signal) => {
    const response = await fetch(url, { method: 'HEAD', signal, credentials: 'omit' })
    await response.body?.cancel()
    if (!response.ok) throw new Error(`Public artifact unavailable: ${response.status}`)
  })
}
if (process.env.VERIFY_LATEST === 'true') {
  const latest = JSON.parse(
    await retry((signal) => readPublicText(publicReleaseUrl(repository, 'latest.json'), signal)),
  )
  if (JSON.stringify(latest) !== JSON.stringify(expectedUpdate))
    throw new Error('Stable updater feed was not promoted')
}
console.log('Public installers, signed update metadata, checksums and bilingual notes verified')
