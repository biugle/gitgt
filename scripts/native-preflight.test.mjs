import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nativePreflightError } from './native-preflight.mjs'

const valid = {
  action: 'dev',
  nodeVersion: '24.22.3',
  nodeRange: '>=22.12.0',
  packageManager: 'pnpm@10.20.0',
  packageManagerUserAgent: 'pnpm/10.20.0 npm/? node/v24.22.3 win32 x64',
  platform: 'win32',
  hasMsvcToolchain: true,
}

test('native commands reject a Node.js version below the project requirement', () => {
  assert.match(
    nativePreflightError({ ...valid, nodeVersion: '18.20.0' }),
    /requires Node\.js 22\.12\.0 or newer/,
  )
})

test('native commands require the pinned pnpm version and one matching Node runtime', () => {
  assert.match(
    nativePreflightError({
      ...valid,
      packageManagerUserAgent: 'pnpm/9.5.0 npm/? node/v24.22.3 win32 x64',
    }),
    /pins pnpm 10\.20\.0/,
  )
  assert.match(
    nativePreflightError({
      ...valid,
      packageManagerUserAgent: 'pnpm/10.20.0 npm/? node/v18.20.0 win32 x64',
    }),
    /different runtimes/,
  )
})

test('Windows native commands require the configured MSVC x64 and SDK tools', () => {
  assert.match(
    nativePreflightError({ ...valid, hasMsvcToolchain: false }),
    /Visual Studio 2022 C\+\+ x64 tools and Windows SDK/,
  )
  assert.equal(
    nativePreflightError({ ...valid, platform: 'darwin', hasMsvcToolchain: false }),
    null,
  )
})

test('non-native commands do not require the desktop compiler toolchain', () => {
  assert.equal(nativePreflightError({ ...valid, action: 'test', nodeVersion: '18.20.0' }), null)
})
