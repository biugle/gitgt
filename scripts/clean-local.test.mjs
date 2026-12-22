import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { removeMacDevBundles, withLocalCleanup } from './development/clean-local.mjs'

test('installed development cleanup removes only verified Dev bundles and preserves production', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-clean-local-'))
  const dev = { name: 'GitGT Dev', identifier: 'dev.gitgt.desktop.development' }
  try {
    const system = join(root, 'system')
    const user = join(root, 'user')
    const production = join(system, 'GitGT.app')
    const installed = [join(system, `${dev.name}.app`), join(user, `${dev.name}.app`)]
    for (const bundle of [...installed, production]) mkdirSync(bundle, { recursive: true })
    assert.throws(
      () => removeMacDevBundles(dev, [system], () => 'dev.gitgt.desktop'),
      /different bundle identifier/,
    )
    assert.ok(existsSync(installed[0]))
    assert.deepEqual(
      removeMacDevBundles(dev, [system, user], () => dev.identifier),
      installed,
    )
    assert.ok(existsSync(production))
    assert.deepEqual(
      removeMacDevBundles(dev, [system, user], () => dev.identifier),
      [],
    )
    symlinkSync(production, installed[0], 'junction')
    assert.throws(
      () => removeMacDevBundles(dev, [system], () => dev.identifier),
      /linked or unexpected/,
    )
    assert.ok(existsSync(production))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('local acceptance and verification clean before work and finally even when work fails', async () => {
  for (const failure of [false, true]) {
    const calls = []
    const operation = withLocalCleanup(
      () => calls.push('clean'),
      () => {
        calls.push('work')
        if (failure) throw new Error('failed acceptance')
      },
    )
    if (failure) await assert.rejects(operation, /failed acceptance/)
    else await operation
    assert.deepEqual(calls, ['clean', 'work', 'clean'])
  }
})
