import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { EMPTY_DOWNLOADS, classifyAsset, readManifest } from '../site/src/downloads.mjs'
import { releaseNotesLanguages } from '../src/shared/release-notes.mjs'
import { publicDownloads } from './public-release.mjs'
const root = resolve(import.meta.dirname, '..')
const app = JSON.parse(readFileSync(resolve(root, 'app.config.json'), 'utf8'))
const site = JSON.parse(readFileSync(resolve(root, 'site/site.config.json'), 'utf8'))
const destination = resolve(
  root,
  process.argv.includes('--build') ? 'site/.generated/build/public' : 'site/.generated/dev/public',
)
rmSync(destination, { recursive: true, force: true })
mkdirSync(destination, { recursive: true })
cpSync(resolve(root, 'site/public'), destination, { recursive: true })
cpSync(resolve(root, 'assets/icon.svg'), resolve(destination, 'icon.svg'))
let manifest = { ...EMPTY_DOWNLOADS }
const repository = process.env.VITE_PUBLIC_REPOSITORY || app.repository
const recordedRelease = resolve(root, 'site/published-release.json')
if (process.env.SITE_DOWNLOADS_FILE) {
  manifest = readManifest(
    JSON.parse(readFileSync(process.env.SITE_DOWNLOADS_FILE, 'utf8')),
    repository,
  )
} else if (!process.argv.includes('--local') && existsSync(recordedRelease)) {
  const recorded = JSON.parse(readFileSync(recordedRelease, 'utf8'))
  if (recorded.repository === repository) manifest = readManifest(recorded, repository)
}
// Vercel snapshots come from the published release, not a manually edited source file.
if (
  !process.argv.includes('--local') &&
  !process.env.SITE_DOWNLOADS_FILE &&
  repository &&
  (process.env.VERCEL === '1' || process.env.SITE_FETCH_RELEASE === 'true')
) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)
  try {
    manifest = await publicDownloads(repository, controller.signal)
  } catch {
    console.warn('Published downloads unavailable; keeping the validated fallback snapshot')
  } finally {
    clearTimeout(timeout)
  }
}
if (process.argv.includes('--local')) {
  if (process.platform !== 'darwin')
    throw new Error(
      'Local .app acceptance packaging requires macOS; use published artifacts on other systems',
    )
  const candidates = [
    resolve(root, `src-tauri/target/release/bundle/macos/${app.name}.app`),
    resolve(root, `artifacts/${app.name}.app`),
  ]
  const bundle = candidates.find((path) => existsSync(path))
  if (!bundle) throw new Error('Build a macOS .app before preparing a local download')
  const version = execFileSync(
    '/usr/libexec/PlistBuddy',
    ['-c', 'Print:CFBundleShortVersionString', `${bundle}/Contents/Info.plist`],
    { encoding: 'utf8' },
  ).trim()
  if (version !== app.version)
    throw new Error('Build the current application version before preparing the local download')
  const executable = execFileSync(
    '/usr/libexec/PlistBuddy',
    ['-c', 'Print:CFBundleExecutable', `${bundle}/Contents/Info.plist`],
    { encoding: 'utf8' },
  ).trim()
  const architectures = execFileSync('lipo', ['-archs', `${bundle}/Contents/MacOS/${executable}`], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
  const architecture = architectures.length > 1 ? 'universal' : architectures[0]
  const name = `${app.name.replace(/\s+/g, '-')}_${version}_${architecture}.app.zip`
  mkdirSync(resolve(destination, 'downloads'), { recursive: true })
  const archive = resolve(destination, 'downloads', name)
  execFileSync('ditto', ['-c', '-k', '--keepParent', bundle, archive])
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of createReadStream(archive)) {
    hash.update(chunk)
    size += chunk.length
  }
  manifest = {
    version,
    local: true,
    date: new Date().toISOString(),
    notes: readFileSync(resolve(root, 'changes/unreleased.md'), 'utf8')
      .replace(/^# Unreleased\s*/, '')
      .trim(),
    notesByLanguage: releaseNotesLanguages({
      notesByLanguage: {
        en: readFileSync(resolve(root, 'changes/unreleased.md'), 'utf8')
          .replace(/^#.*\n/, '')
          .trim(),
        zh: readFileSync(resolve(root, 'changes/unreleased.zh.md'), 'utf8')
          .replace(/^#.*\n/, '')
          .trim(),
      },
    }),
    assets: [
      { name, url: `downloads/${name}`, size, ...classifyAsset(name), sha256: hash.digest('hex') },
    ],
  }
}
writeFileSync(resolve(destination, 'downloads.json'), JSON.stringify(manifest, null, 2) + '\n')
if (site.url) {
  const url = new URL(site.url)
  if (url.protocol !== 'https:' || url.username || url.password)
    throw new Error('Use a public HTTPS website URL')
  writeFileSync(
    resolve(destination, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${new URL('sitemap.xml', url).href}\n`,
  )
  writeFileSync(
    resolve(destination, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url.href}</loc></url></urlset>`,
  )
}
console.log(
  `Website prepared; ${manifest.assets.length} actual download(s), ${manifest.local ? 'local acceptance' : 'published or unconfigured'}`,
)
