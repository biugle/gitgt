import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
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

// Catch accidental broadening of regular release triggers and the draft-only recovery contract.
test('Windows release initializes the x64 MSVC environment before native packaging', () => {
  const release = readFileSync('.github/workflows/release.yml', 'utf8')
  const setupIndex = release.indexOf('uses: ilammy/msvc-dev-cmd@v1')
  const buildIndex = release.indexOf('uses: tauri-apps/tauri-action@v0')
  assert.ok(setupIndex >= 0 && setupIndex < buildIndex)
  const stepStart = release.lastIndexOf('\n      -', setupIndex)
  const setupStep = release.slice(stepStart, buildIndex)
  assert.match(setupStep, /if: runner\.os == 'Windows'/)
  assert.match(setupStep, /arch: x64/)
  assert.match(release, /FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: true/)
})

test('workflow policy limits releases to version tags or explicit unpublished-tag dispatch', async () => {
  const { checkWorkflowTriggers } = await import('./check-workflows.mjs')
  const release = readFileSync('.github/workflows/release.yml', 'utf8')
  const website = JSON.parse(readFileSync('vercel.json', 'utf8'))
  checkWorkflowTriggers(release, website)
  assert.throws(() =>
    checkWorkflowTriggers(release.replace('bundles: nsis', 'bundles: nsis,msi'), website),
  )
  assert.throws(() =>
    checkWorkflowTriggers(release.replace('bundles: app,dmg', 'bundles: dmg'), website),
  )
  assert.throws(() =>
    checkWorkflowTriggers(
      release.replace('includeUpdaterJson: false', 'uploadUpdaterJson: false'),
      website,
    ),
  )
  assert.throws(() =>
    checkWorkflowTriggers(release.replace('releaseDraft: true', 'releaseDraft: false'), website),
  )
  assert.throws(() =>
    checkWorkflowTriggers(release.replace("tags: ['v*']", 'branches: [main]'), website),
  )
  assert.throws(() =>
    checkWorkflowTriggers(
      release.replace(/  workflow_dispatch:\n[\s\S]*?(?=^permissions:)/m, ''),
      website,
    ),
  )
  assert.throws(() =>
    checkWorkflowTriggers(
      release.replace('This version is already published; use a new tag', 'This is allowed'),
      website,
    ),
  )
  assert.throws(() =>
    checkWorkflowTriggers(
      release.replace(
        'gh release create "${tag}" --draft --title "${tag}" --notes-file release-notes.md',
        'gh release view "${tag}" >/dev/null',
      ),
      website,
    ),
  )
  assert.throws(() =>
    checkWorkflowTriggers(
      release.replace(
        'gh release view "${tag}" --json assets --jq \'.assets[].name\'',
        'gh api --paginate "repos/${GITHUB_REPOSITORY}/releases/${release_id}/assets"',
      ),
      website,
    ),
  )
  assert.throws(() =>
    checkWorkflowTriggers(
      release.replace(
        '[[ "${release_id}" =~ ^[1-9][0-9]*$ ]]',
        '[[ "${release_id}" =~ ^[1-9][0-9]*$ ]]\n          gh api "repos/${GITHUB_REPOSITORY}/releases/${release_id}" --jq .draft | grep -qx true',
      ),
      website,
    ),
  )
  assert.throws(() =>
    checkWorkflowTriggers(
      release.replace(
        'tauriScript: pnpm exec node scripts/native.mjs',
        'tauriScript: node scripts/native.mjs',
      ),
      website,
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

test('release and verification jobs cannot share test state or publishing authority', async () => {
  const { checkWorkflowTriggers } = await import('./check-workflows.mjs')
  const release = readFileSync('.github/workflows/release.yml', 'utf8')
  const verify = readFileSync('.github/workflows/verify.yml', 'utf8')
  const website = JSON.parse(readFileSync('vercel.json', 'utf8'))
  checkWorkflowTriggers(release, website, verify)
  for (const changed of [
    release.replace('needs: [resolve, verify]', 'needs: resolve'),
    release.replace('needs: [prepare, build, linux]', 'needs: [prepare, build]'),
    release.replace('source_sha: ${{ needs.prepare.outputs.source_sha }}', 'source_sha: main'),
    release.replace('needs: prepare', 'needs: resolve'),
    release.replace('key: release-', 'key: verify-'),
    release.replace('      - run: pnpm install --frozen-lockfile', '      - run: pnpm test:rust'),
    release.replace('ref: ${{ needs.resolve.outputs.source_sha }}', 'ref: main'),
    release + '\n      GIT_CONFIG_COUNT: 1',
    release + '\n      - run: pnpm clean:local',
    release + '\n      - run: node scripts/development/lifecycle.mjs app',
  ])
    assert.throws(() => checkWorkflowTriggers(changed, website, verify))
  for (const changed of [
    verify.replace('contents: read', 'contents: write'),
    verify.replace('ref: ${{ inputs.source_sha }}', 'ref: main'),
    verify.replace('pnpm test:rust', 'pnpm build'),
    verify.replace('windows-latest', 'ubuntu-latest'),
    verify.replace('key: verify-', 'key: release-'),
    verify + '\n      - uses: actions/upload-artifact@v6',
    verify + '\n          cache: pnpm',
    verify + '\n      - run: gh release create test',
  ])
    assert.throws(() => checkWorkflowTriggers(release, website, changed))
})
