import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

function prepareNativeFixture(root) {
  writeFileSync(join(root, 'native.mjs'), readFileSync(new URL('./native.mjs', import.meta.url)))
  writeFileSync(
    join(root, 'native-preflight.mjs'),
    readFileSync(new URL('./native-preflight.mjs', import.meta.url)),
  )
  writeFileSync(
    join(root, 'build-profile.mjs'),
    readFileSync(new URL('./build-profile.mjs', import.meta.url)),
  )
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ engines: { node: '>=22.12.0' }, packageManager: 'pnpm@10.20.0' }),
  )
  writeFileSync(join(root, 'app.config.json'), JSON.stringify({ updates: { enabled: false } }))

  const environment = {
    ...process.env,
    npm_config_user_agent: `pnpm/10.20.0 npm/? node/v${process.versions.node} ${process.platform} x64`,
  }
  if (process.platform === 'win32') {
    const vcTools = join(root, 'fake-vc', '14.44.35207')
    const sdkTools = join(root, 'fake-sdk', 'bin', '10.0.26100.0', 'x64')
    mkdirSync(join(vcTools, 'bin', 'Hostx64', 'x64'), { recursive: true })
    mkdirSync(sdkTools, { recursive: true })
    writeFileSync(join(vcTools, 'bin', 'Hostx64', 'x64', 'link.exe'), '')
    writeFileSync(join(sdkTools, 'rc.exe'), '')
    environment.VCToolsInstallDir = `${vcTools}\\`
    environment.WindowsSdkDir = join(root, 'fake-sdk')
    environment.WindowsSDKVersion = '10.0.26100.0\\'
  }
  return environment
}

test('native packaging never launches its CLI when asynchronous configuration fails', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-native-test-'))
  try {
    const environment = prepareNativeFixture(root)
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
      env: environment,
    })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /CONFIGURATION_FAILED/)
    assert.doesNotMatch(result.stdout, /CLI_SHOULD_NOT_RUN/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('native packaging rejects a stale package manager before rewriting host configuration', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-native-test-'))
  try {
    const environment = prepareNativeFixture(root)
    environment.npm_config_user_agent = `pnpm/9.5.0 npm/? node/v${process.versions.node} ${process.platform} x64`
    writeFileSync(
      join(root, 'configure.mjs'),
      'import { writeFileSync } from "node:fs"; export async function configure() { writeFileSync("configured.txt", "yes") }',
    )
    writeFileSync(join(root, 'app.config.json'), JSON.stringify({ updates: { enabled: false } }))
    mkdirSync(join(root, 'node_modules/@tauri-apps/cli'), { recursive: true })
    writeFileSync(
      join(root, 'node_modules/@tauri-apps/cli/tauri.js'),
      'console.log("CLI_SHOULD_NOT_RUN")',
    )
    const result = spawnSync(process.execPath, [join(root, 'native.mjs'), 'dev'], {
      cwd: root,
      encoding: 'utf8',
      env: environment,
    })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /pins pnpm 10\.20\.0/)
    assert.equal(existsSync(join(root, 'configured.txt')), false)
    assert.doesNotMatch(result.stdout, /CLI_SHOULD_NOT_RUN/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('native packaging preserves caller identity and forwards bundle arguments without separators', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-native-test-'))
  try {
    const environment = prepareNativeFixture(root)
    const pathKey = Object.keys(environment).find((key) => key.toLowerCase() === 'path') ?? 'PATH'
    const nodeDirectory = dirname(process.execPath)
    const first = join(root, 'tools')
    const second = join(root, 'more tools')
    environment[pathKey] = [nodeDirectory, first, '', nodeDirectory, second].join(delimiter)
    writeFileSync(join(root, 'configure.mjs'), 'export async function configure() {}')
    writeFileSync(join(root, 'app.config.json'), JSON.stringify({ updates: { enabled: false } }))
    mkdirSync(join(root, 'node_modules/@tauri-apps/cli'), { recursive: true })
    writeFileSync(
      join(root, 'node_modules/@tauri-apps/cli/tauri.js'),
      'console.log(JSON.stringify({args:process.argv.slice(2),identity:process.env.APPLE_SIGNING_IDENTITY,certificatePresent:"APPLE_CERTIFICATE" in process.env,updaterPasswordPresent:"TAURI_SIGNING_PRIVATE_KEY_PASSWORD" in process.env,nodePath:process.env.PATH.split(process.platform === "win32" ? ";" : ":")[0],linkerPath:process.env.PATH.split(process.platform === "win32" ? ";" : ":")[1],sdkPath:process.env.PATH.split(process.platform === "win32" ? ";" : ":")[2]}))',
    )
    const result = spawnSync(
      process.execPath,
      [join(root, 'native.mjs'), 'build', '--', '--bundles', 'app,dmg'],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...environment,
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
      nodePath: nodeDirectory,
      linkerPath:
        process.platform === 'win32'
          ? resolve(environment.VCToolsInstallDir, 'bin', 'Hostx64', 'x64')
          : first,
      sdkPath:
        process.platform === 'win32'
          ? join(environment.WindowsSdkDir, 'bin', '10.0.26100.0', 'x64')
          : second,
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
