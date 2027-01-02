import { test } from 'node:test'
import assert from 'node:assert/strict'
import pkg from '../package.json' with { type: 'json' }
import { buildProfile } from './build-profile.mjs'
import { bundleSettings } from './configure.mjs'
const product = {
  name: 'GitGT',
  identifier: 'dev.gitgt.desktop',
  development: { name: 'GitGT Dev', identifier: 'dev.gitgt.desktop.development' },
}
const tauri = { app: { windows: [{ label: 'main', title: 'GitGT', width: 1440, height: 900 }] } }
test('development isolates identity, window title, build outputs and frontend storage without rewriting production metadata', () => {
  const before = JSON.stringify({ product, tauri })
  const profile = buildProfile(product, tauri, ['dev'], { EXISTING: 'preserved' }, '/project')
  const overlay = JSON.parse(profile.args[profile.args.indexOf('--config') + 1])
  assert.equal(overlay.identifier, 'dev.gitgt.desktop.development')
  assert.equal(overlay.productName, 'GitGT Dev')
  assert.equal(overlay.app.windows[0].width, 1440)
  assert.equal(overlay.app.windows[0].title, 'GitGT Dev')
  assert.equal(overlay.bundle.createUpdaterArtifacts, false)
  assert.equal(profile.environment.VITE_GITGT_DEVELOPMENT, 'true')
  assert.equal(profile.environment.EXISTING, 'preserved')
  assert.match(profile.environment.CARGO_TARGET_DIR, /target[/\\]development$/)
  assert.equal(JSON.stringify({ product, tauri }), before)
  for (const option of ['--config', '--config=other.json', '-c', '-cother.json']) {
    assert.throws(() => buildProfile(product, tauri, ['dev', option, 'other.json']), /overridden/)
  }
})

test('development refuses colliding product names, identifiers and invalid package paths', () => {
  for (const override of [
    { name: product.name.toUpperCase() },
    { name: product.name + ' ' },
    { name: '../other' },
    { identifier: product.identifier },
    { identifier: '../other' },
  ]) {
    const config = { ...product, development: { ...product.development, ...override } }
    assert.throws(() => buildProfile(config, tauri, ['dev']), /distinct/)
  }
})

test('Windows Dev packages identify the Dev binary independently of production', () => {
  for (const target of ['nsis', 'app']) {
    const native = { ...tauri, bundle: { targets: [target] } }
    const { args } = buildProfile(product, native, ['build', '--development'])
    assert.equal(
      JSON.parse(args.at(-1)).mainBinaryName,
      target === 'nsis' ? product.development.name : undefined,
    )
  }
})

test('production cannot inherit a Dev frontend or its build directory', () => {
  const dev = buildProfile(product, tauri, ['dev'], {}, '/project')
  const production = buildProfile(product, null, ['build'], dev.environment, '/project')
  assert.equal(production.environment.VITE_GITGT_DEVELOPMENT, 'false')
  assert.equal(production.environment.CARGO_TARGET_DIR, undefined)
  assert.equal(dev.environment.VITE_GITGT_DEVELOPMENT, 'true')
  const custom = { CARGO_TARGET_DIR: 'custom' }
  assert.equal(
    buildProfile(product, null, ['build'], custom).environment.CARGO_TARGET_DIR,
    'custom',
  )
})

test('production remains unchanged while an explicit development package uses the same isolation as app:dev', () => {
  assert.deepEqual(buildProfile(product, null, ['build', '--bundles', 'app'], {}).args, [
    'build',
    '--bundles',
    'app',
  ])
  const profile = buildProfile(
    product,
    tauri,
    ['build', '--development', '--bundles', 'app'],
    {},
    '/project',
  )
  assert.equal(profile.args.includes('--development'), false)
  assert.equal(profile.args[0], 'build')
  assert.equal(JSON.parse(profile.args.at(-1)).identifier, product.development.identifier)
})

test('standalone build and full verification each typecheck the desktop once before bundling', () => {
  const steps = (name) =>
    pkg.scripts[name].split(' && ').flatMap((command) => {
      const subcommand = /^pnpm ([\w:-]+)$/.exec(command)?.[1]
      return subcommand && Object.hasOwn(pkg.scripts, subcommand) ? steps(subcommand) : command
    })
  const desktop = [
    'tsc --noEmit',
    'vite build',
    'node scripts/minify-theme-boot.mjs',
    'node scripts/budget.mjs',
  ]
  assert.deepEqual(steps('build'), desktop)
  assert.deepEqual(
    steps('verify').filter((step) => desktop.includes(step)),
    desktop,
  )
})

test('manual Linux installers never sign or change the existing release targets', () => {
  for (const signed of [true, false]) {
    const linux = bundleSettings('linux', signed)
    assert.deepEqual(linux.targets, ['deb', 'appimage'])
    assert.equal(linux.createUpdaterArtifacts, false)
    assert.ok(linux.linux.deb.depends.includes('git'))
    assert.deepEqual(bundleSettings('darwin', signed), {
      targets: ['app', 'dmg'],
      createUpdaterArtifacts: signed,
    })
    assert.deepEqual(bundleSettings('win32', signed), {
      targets: ['nsis'],
      createUpdaterArtifacts: signed,
    })
  }
})
