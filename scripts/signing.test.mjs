import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { checkReleaseEnvironment, decodeSigningText } from './release-preflight.mjs'
import { verifyUpdaterAssets } from './verify-updater-assets.mjs'
const encoded = (length) => {
  const bytes = Buffer.alloc(length)
  bytes.write('Ed')
  return Buffer.from('untrusted comment: test\n' + bytes.toString('base64') + '\n').toString(
    'base64',
  )
}
test('release rejects missing keys, malformed public keys and non-version tags', () => {
  const env = { GITHUB_REF_NAME: 'v1.0.0', SIGNING_KEY: 'private', UPDATER_KEY: encoded(42) }
  checkReleaseEnvironment(env)
  for (const change of [{ SIGNING_KEY: '' }, { UPDATER_KEY: 'bad' }, { GITHUB_REF_NAME: 'main' }])
    assert.throws(() => checkReleaseEnvironment({ ...env, ...change }))
  assert.throws(() => decodeSigningText(encoded(74), 'public key'))
})
test('optional OS signing cannot silently accept an incomplete configured identity', () => {
  checkReleaseEnvironment({}, true)
  assert.throws(() => checkReleaseEnvironment({ WINDOWS_CERTIFICATE: 'certificate' }, true))
  assert.throws(() =>
    checkReleaseEnvironment(
      { APPLE_ID: 'id', APPLE_PASSWORD: 'password', APPLE_TEAM_ID: 'team' },
      true,
    ),
  )
})
test('signature verification deduplicates universal artifacts and stops publication on mismatch', () => {
  const directory = mkdtempSync(join(tmpdir(), 'gitgt-signing-test-'))
  try {
    writeFileSync(join(directory, 'app.tar.gz.sig'), encoded(74))
    const artifact = { url: 'https://github.com/owner/repo/releases/download/v1.0.0/app.tar.gz' }
    const manifest = { platforms: { 'darwin-aarch64': artifact, 'darwin-x86_64': artifact } }
    let calls = 0
    verifyUpdaterAssets(directory, manifest, encoded(42), (command, args) => {
      calls++
      assert.equal(command, 'minisign')
      assert.equal(args[args.indexOf('-m') + 1], join(directory, 'app.tar.gz'))
    })
    assert.equal(calls, 1)
    assert.throws(
      () =>
        verifyUpdaterAssets(directory, manifest, encoded(42), () => {
          throw new Error('bad signature')
        }),
      /signature verification failed/,
    )
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

// Catch accidental broadening of regular release triggers and draft API regressions.
test('workflow policy keeps draft access tag-scoped and separates builds from release upload', async () => {
  const { checkWorkflowTriggers } = await import('./check-workflows.mjs')
  const { readFileSync } = await import('node:fs')
  const release = readFileSync('.github/workflows/release.yml', 'utf8')
  const website = JSON.parse(readFileSync('vercel.json', 'utf8'))
  const releaseApi = readFileSync('scripts/release-github.mjs', 'utf8')
  const reject = (changedRelease = release, changedApi = releaseApi) =>
    assert.throws(() => checkWorkflowTriggers(changedRelease, website, changedApi))
  checkWorkflowTriggers(release, website, releaseApi)

  reject(release.replace('bundles: nsis', 'bundles: nsis,msi'))
  reject(release.replace('bundles: app,dmg', 'bundles: dmg'))
  reject(release.replace('includeUpdaterJson: false', 'uploadUpdaterJson: false'))
  reject(release.replace("tags: ['v*']", 'branches: [main]'))
  reject(release.replace(/  workflow_dispatch:\n[\s\S]*?(?=^permissions:)/m, ''))
  reject(
    release.replace('node .workflow-tools/scripts/release-github.mjs prepare', 'gh release view'),
  )

  const releaseIdExpression = '$' + '{{ needs.prepare.outputs.release_id }}'
  reject(
    release.replace(
      '          tauriScript: pnpm exec node scripts/native.mjs',
      '          releaseId: ' +
        releaseIdExpression +
        '\n          tauriScript: pnpm exec node scripts/native.mjs',
    ),
  )
  reject(
    release.replace(
      'node .workflow-tools/scripts/release-github.mjs upload-assets',
      'gh release upload',
    ),
  )
  reject(
    release,
    releaseApi.replace("'/releases/tags/' + encodeURIComponent(tag)", "'/releases/' + databaseId"),
  )
  reject(
    release,
    releaseApi.replace(
      "this.request('PATCH', this.repositoryPath + '/releases/' + releaseId",
      "this.request('GET', this.repositoryPath + '/releases/' + releaseId",
    ),
  )
  reject(
    release,
    releaseApi.replace(
      "this.request('DELETE', this.repositoryPath + '/releases/assets/' + id",
      "this.request('GET', this.repositoryPath + '/releases/assets/' + id",
    ),
  )
  reject(
    release,
    releaseApi.replace(
      /transport\(\s*endpoint,\s*\{\s*method: 'POST'/m,
      "transport(endpoint, { method: 'GET'",
    ),
  )
  reject(release, releaseApi.replace(/makeLatest/g, 'makeLegacy'))
  reject(
    release,
    releaseApi.replace(
      "this.request('POST', this.repositoryPath + '/releases'",
      "this.request('GET', this.repositoryPath + '/releases'",
    ),
  )

  assert.throws(() =>
    checkWorkflowTriggers(release, {
      ...website,
      git: { deploymentEnabled: { main: true, '*': true } },
    }),
  )
  assert.throws(() => checkWorkflowTriggers(release, { ...website, outputDirectory: 'dist' }))
})
