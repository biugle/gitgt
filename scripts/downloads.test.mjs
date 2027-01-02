import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import {
  classifyAsset,
  githubRelease,
  preferredAsset,
  platformFromUserAgent,
  readManifest,
  safeDownloadUrl,
} from '../site/src/downloads.mjs'
test('detects the visitor desktop platform for the initial download choice', () => {
  assert.equal(platformFromUserAgent('Windows NT 10.0; Win64; x64'), 'windows')
  assert.equal(platformFromUserAgent('X11; Linux x86_64'), 'linux')
  assert.equal(platformFromUserAgent('X11; Linux aarch64'), null)
  assert.equal(platformFromUserAgent('X11; CrOS x86_64'), null)
  assert.equal(platformFromUserAgent('Macintosh; Intel Mac OS X 14_0'), 'macos')
  assert.equal(platformFromUserAgent('Linux; Android 16'), null)
  assert.equal(platformFromUserAgent('iPhone OS 18_0 like Mac OS X'), null)
  assert.equal(platformFromUserAgent('Unknown'), null)
})
test('downloads expose real installers and reject updater data, foreign hosts and draft releases', () => {
  assert.equal(classifyAsset('GitGT.app.tar.gz'), null)
  assert.equal(classifyAsset('latest.json'), null)
  assert.deepEqual(classifyAsset('GitGT_amd64.AppImage'), {
    platform: 'linux',
    format: 'AppImage',
    architecture: 'x64',
  })
  assert.equal(classifyAsset('GitGT.AppImage.sig'), null)
  assert.equal(classifyAsset('GitGT.AppImage.tar.gz'), null)
  assert.equal(classifyAsset('GitGT_amd64.deb').format, 'DEB')
  assert.equal(classifyAsset('app-arm64.dmg').architecture, 'ARM64')
  assert.equal(
    safeDownloadUrl('https://github.com.evil.example/a/b/releases/download/v1/app.exe', 'a/b'),
    null,
  )
  assert.equal(
    safeDownloadUrl('https://github.com/other/repo/releases/download/v1/app.exe', 'a/b'),
    null,
  )
  const release = {
    tag_name: 'v1.2.3',
    body: '<script>text</script>',
    assets: [
      {
        name: 'app-x64-setup.exe',
        size: 100,
        browser_download_url: 'https://github.com/a/b/releases/download/v1.2.3/app-x64-setup.exe',
        digest: 'sha256:' + 'a'.repeat(64),
      },
      { name: 'app-x64.deb', size: 200, browser_download_url: 'https://evil.example/app.deb' },
    ],
  }
  const manifest = githubRelease(release, 'a/b')
  assert.equal(manifest.version, '1.2.3')
  assert.equal(manifest.assets.length, 1)
  assert.equal(preferredAsset(manifest, 'windows').sha256, 'a'.repeat(64))
  assert.throws(() => githubRelease({ ...release, draft: true }, 'a/b'))
  assert.throws(() => githubRelease({ ...release, prerelease: true }, 'a/b'))
})
test('local acceptance metadata cannot escape its downloads directory', () => {
  const base = {
    version: '1.0.0',
    local: true,
    assets: [
      {
        name: 'GitGT-arm64.app.zip',
        platform: 'macos',
        size: 100,
        url: 'downloads/GitGT-arm64.app.zip',
      },
    ],
  }
  assert.equal(readManifest(base, '').assets.length, 1)
  assert.equal(
    readManifest(
      { ...base, assets: [{ ...base.assets[0], url: 'downloads/../../secrets.app.zip' }] },
      '',
    ).assets.length,
    0,
  )
})

test('a stable release requires all four direct installers, tracks their hashes and prefers AppImage over DEB', (t) => {
  const cwd = mkdtempSync(resolve(tmpdir(), 'gitgt-download-check-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const create = () =>
    execFileSync(process.execPath, [resolve('scripts/make-downloads.mjs'), cwd], {
      cwd,
      stdio: 'pipe',
      env: { ...process.env, VERSION: '1.2.3', GITHUB_REPOSITORY: 'a/b' },
    })
  const image = 'GitGT_1.2.3_amd64.AppImage'
  const deb = 'GitGT_1.2.3_amd64.deb'
  for (const file of [
    'GitGT_1.2.3_universal.dmg',
    'GitGT_1.2.3_x64-setup.exe',
    deb,
    'GitGT.app.tar.gz',
    'GitGT.app.tar.gz.sig',
    'release-notes.en.md',
    'release-notes.zh.md',
  ])
    writeFileSync(resolve(cwd, file), file)
  assert.throws(create, /Expected a DMG/)
  writeFileSync(resolve(cwd, image), '')
  assert.throws(create, /Expected a DMG/)
  writeFileSync(resolve(cwd, image), image)
  create()
  const raw = JSON.parse(readFileSync(resolve(cwd, 'downloads.json'), 'utf8'))
  const manifest = readManifest(raw, 'a/b')
  assert.equal(manifest.assets.length, 4)
  const hashes = readFileSync(resolve(cwd, 'SHA256SUMS.txt'), 'utf8')
  for (const name of [image, deb]) {
    const sha = createHash('sha256').update(name).digest('hex')
    assert.equal(manifest.assets.find((a) => a.name === name).sha256, sha)
    assert.ok(hashes.includes(sha + '  ' + name))
  }
  const url = 'https://github.com/a/b/releases/download/v1.2.3/'
  assert.equal(preferredAsset(manifest, 'linux').url, url + image)
  const fallback = githubRelease(
    {
      tag_name: 'v1.2.3',
      assets: [deb, image].map((name) => ({ name, browser_download_url: url + name, size: 10 })),
    },
    'a/b',
  )
  assert.equal(preferredAsset(fallback, 'linux').url, url + image)
  assert.equal(preferredAsset({ assets: fallback.assets.slice(0, 1) }, 'linux').url, url + deb)
  assert.equal(preferredAsset({ assets: [] }, 'linux'), undefined)
  const onlyLinux = githubRelease(
    {
      tag_name: 'v1.2.3',
      assets: [image].map((name) => ({
        name,
        size: 100,
        browser_download_url: url + name,
        digest: 'sha256:' + 'f'.repeat(64),
      })),
    },
    'a/b',
  )
  assert.equal(preferredAsset(onlyLinux, 'linux').sha256, 'f'.repeat(64))
  assert.equal(preferredAsset(onlyLinux, 'windows'), undefined)
})
