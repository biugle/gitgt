import { test } from 'node:test'
import assert from 'node:assert/strict'
import pkg from '../package.json' with { type: 'json' }
import { buildProfile } from './build-profile.mjs'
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
  assert.throws(() => buildProfile(product, tauri, ['dev', '--config', 'other.json']))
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
