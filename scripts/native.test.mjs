import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

test('native packaging never launches its CLI when asynchronous configuration fails', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-native-test-'))
  try {
    writeFileSync(join(root, 'native.mjs'), readFileSync(new URL('./native.mjs', import.meta.url)))
    writeFileSync(
      join(root, 'build-profile.mjs'),
      readFileSync(new URL('./build-profile.mjs', import.meta.url)),
    )
    writeFileSync(
      join(root, 'configure.mjs'),
      'export async function configure() { await new Promise(resolve => setTimeout(resolve, 100)); throw new Error("CONFIGURATION_FAILED") }',
    )
    mkdirSync(join(root, 'node_modules/@tauri-apps/cli'), { recursive: true })
    writeFileSync(
      join(root, 'node_modules/@tauri-apps/cli/tauri.js'),
      'console.log("CLI_SHOULD_NOT_RUN")',
    )
    const result = spawnSync(process.execPath, [join(root, 'native.mjs'), 'build'], {
      cwd: root,
      encoding: 'utf8',
    })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /CONFIGURATION_FAILED/)
    assert.doesNotMatch(result.stdout, /CLI_SHOULD_NOT_RUN/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('native packaging preserves caller identity and forwards bundle arguments without separators', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-native-test-'))
  try {
    writeFileSync(join(root, 'native.mjs'), readFileSync(new URL('./native.mjs', import.meta.url)))
    writeFileSync(
      join(root, 'build-profile.mjs'),
      readFileSync(new URL('./build-profile.mjs', import.meta.url)),
    )
    writeFileSync(join(root, 'configure.mjs'), 'export async function configure() {}')
    writeFileSync(join(root, 'app.config.json'), JSON.stringify({ updates: { enabled: false } }))
    mkdirSync(join(root, 'node_modules/@tauri-apps/cli'), { recursive: true })
    writeFileSync(
      join(root, 'node_modules/@tauri-apps/cli/tauri.js'),
      'console.log(JSON.stringify({args:process.argv.slice(2),identity:process.env.APPLE_SIGNING_IDENTITY,certificatePresent:"APPLE_CERTIFICATE" in process.env,updaterPasswordPresent:"TAURI_SIGNING_PRIVATE_KEY_PASSWORD" in process.env}))',
    )
    const result = spawnSync(
      process.execPath,
      [join(root, 'native.mjs'), 'build', '--', '--bundles', 'app,dmg'],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          APPLE_SIGNING_IDENTITY: 'Caller signing identity',
          APPLE_CERTIFICATE: '',
          TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '',
        },
      },
    )
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout.trim()), {
      args: ['build', '--bundles', 'app,dmg'],
      identity: 'Caller signing identity',
      certificatePresent: false,
      updaterPasswordPresent: true,
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
