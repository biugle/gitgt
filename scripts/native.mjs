import { spawn } from 'node:child_process'
import { delimiter, dirname, resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { configure } from './configure.mjs'
import { buildProfile } from './build-profile.mjs'
import {
  findMsvcLinkerDirectory,
  findWindowsSdkToolDirectory,
  nativePreflightError,
} from './native-preflight.mjs'

// npm and pnpm forward separators differently; keep one portable CLI entrypoint.
const config = JSON.parse(readFileSync('app.config.json', 'utf8'))
const packageMetadata = JSON.parse(readFileSync('package.json', 'utf8'))
const input = process.argv.slice(2).filter((argument) => argument !== '--')
const linkerDirectory = findMsvcLinkerDirectory({
  platform: process.platform,
  pathValue: process.env.PATH,
  vcToolsInstallDir: process.env.VCToolsInstallDir,
})
const sdkToolDirectory = findWindowsSdkToolDirectory({
  platform: process.platform,
  windowsSdkDir: process.env.WindowsSdkDir,
  windowsSdkVersion: process.env.WindowsSDKVersion,
})
const preflightError = nativePreflightError({
  action: input[0],
  nodeVersion: process.versions.node,
  nodeRange: packageMetadata.engines?.node,
  packageManager: packageMetadata.packageManager,
  packageManagerUserAgent: process.env.npm_config_user_agent,
  platform: process.platform,
  hasMsvcToolchain: Boolean(linkerDirectory && sdkToolDirectory),
})

if (preflightError) {
  console.error(preflightError)
  process.exitCode = 1
} else {
  await configure()
  const tauri =
    input[0] === 'dev' || input.includes('--development')
      ? JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'))
      : null
  const { args, environment } = buildProfile(config, tauri, input)
  // Tauri starts the frontend with a nested `pnpm dev`; keep its Node resolution
  // aligned with the runtime that passed the preflight above.
  const pathKey = Object.keys(environment).find((key) => key.toLowerCase() === 'path') ?? 'PATH'
  const nodeDirectory = dirname(process.execPath)
  const priorityDirectories = [nodeDirectory, linkerDirectory, sdkToolDirectory].filter(Boolean)
  const normalizedPriorityDirectories = new Set(
    priorityDirectories.map((directory) =>
      process.platform === 'win32' ? resolve(directory).toLowerCase() : resolve(directory),
    ),
  )
  const pathEntries = String(environment[pathKey] ?? '').split(delimiter)
  environment[pathKey] = [
    ...priorityDirectories,
    ...pathEntries.filter(
      (entry) =>
        entry &&
        !normalizedPriorityDirectories.has(
          process.platform === 'win32' ? resolve(entry).toLowerCase() : resolve(entry),
        ),
    ),
  ].join(delimiter)
  // Missing Actions secrets arrive as empty strings; the bundler treats their presence as configured.
  for (const key of [
    'APPLE_CERTIFICATE',
    'APPLE_CERTIFICATE_PASSWORD',
    'APPLE_SIGNING_IDENTITY',
    'APPLE_ID',
    'APPLE_PASSWORD',
    'APPLE_TEAM_ID',
    'APPLE_API_KEY',
    'APPLE_API_ISSUER',
    'APPLE_API_KEY_PATH',
  ]) {
    if (environment[key] === '') delete environment[key]
  }
  if (process.platform === 'darwin' && args[0] === 'build' && !environment.APPLE_SIGNING_IDENTITY) {
    // A complete local signature is needed even for an offline ARM64 acceptance build.
    // Real distribution keeps the caller's signing identity and configured update workflow.
    environment.APPLE_SIGNING_IDENTITY = '-'
    console.log('macOS build: ad-hoc application signing')
  }
  const child = spawn(
    process.execPath,
    [resolve('node_modules/@tauri-apps/cli/tauri.js'), ...args],
    {
      stdio: 'inherit',
      env: environment,
    },
  )
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
  child.on('error', (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  child.on('exit', (code) => {
    process.exitCode = code ?? 1
  })
}
