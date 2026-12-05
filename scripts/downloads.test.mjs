import { test } from 'node:test'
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
  assert.equal(platformFromUserAgent('X11; Linux x86_64'), null)
  assert.equal(platformFromUserAgent('Macintosh; Intel Mac OS X 14_0'), 'macos')
  assert.equal(platformFromUserAgent('Linux; Android 16'), null)
  assert.equal(platformFromUserAgent('iPhone OS 18_0 like Mac OS X'), null)
  assert.equal(platformFromUserAgent('Unknown'), null)
})
test('downloads expose real installers and reject updater data, foreign hosts and draft releases', () => {
  assert.equal(classifyAsset('GitGT.app.tar.gz'), null)
  assert.equal(classifyAsset('latest.json'), null)
  assert.equal(classifyAsset('GitGT_amd64.AppImage'), null)
  assert.equal(classifyAsset('GitGT_amd64.deb'), null)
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
