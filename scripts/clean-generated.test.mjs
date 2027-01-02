import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { cleanGenerated } from './clean-generated.mjs'

test('removes generated acceptance outputs while preserving caches, sources and external links', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-clean-generated-'))
  try {
    const outputs = [
      'dist',
      'site-dist',
      '.local-acceptance',
      'site/.generated',
      'src-tauri/target/release/bundle',
      'src-tauri/target/universal-apple-darwin/release/bundle',
      'src-tauri/target/development/release/bundle',
      'src-tauri/target/x86_64-unknown-linux-gnu/release/bundle',
      'src-tauri/target/development/x86_64-pc-windows-msvc/release/bundle',
    ]
    const preserved = [
      'src-tauri/target/release/deps',
      'src-tauri/target/development/release/incremental',
      'src-tauri/target/development/release/build/nested/bundle',
      'src-tauri/target/other-project/release/bundle',
      'src-tauri/target/development/other-project/debug/bundle',
      'site/public',
      'artifacts',
      'src',
    ]
    for (const path of [...outputs, ...preserved]) {
      mkdirSync(join(root, path), { recursive: true })
      writeFileSync(join(root, path, 'file'), 'data')
    }
    const link = join(root, 'src-tauri/target/aarch64-apple-darwin')
    const external = join(root, 'outside/release/bundle')
    mkdirSync(external, { recursive: true })
    symlinkSync(join(root, 'outside'), link, 'junction')
    assert.equal(cleanGenerated(root).length, outputs.length)
    for (const path of outputs) assert.equal(existsSync(join(root, path)), false, path)
    for (const path of preserved) assert.equal(existsSync(join(root, path, 'file')), true, path)
    assert.equal(existsSync(external), true)
    assert.deepEqual(cleanGenerated(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
