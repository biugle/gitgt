import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { stageReleaseArtifacts } from './release-artifacts.mjs'

test('preserves Tauri universal updater names in a flat release-asset directory', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-release-assets-'))
  try {
    const source = join(root, 'target', 'universal-apple-darwin', 'release', 'bundle', 'macos')
    const output = join(root, 'release-assets')
    mkdirSync(source, { recursive: true })
    writeFileSync(join(source, 'GitGT.app.tar.gz'), 'archive')
    writeFileSync(join(source, 'GitGT.app.tar.gz.sig'), 'signature')
    writeFileSync(join(source, 'GitGT_0.1.10_universal.dmg'), 'installer')
    assert.deepEqual(
      stageReleaseArtifacts(
        [
          join(source, 'GitGT.app.tar.gz'),
          join(source, 'GitGT.app.tar.gz.sig'),
          join(source, 'GitGT_0.1.10_universal.dmg'),
        ],
        output,
        { target: 'universal-apple-darwin' },
      ),
      [
        'GitGT_universal.app.tar.gz',
        'GitGT_universal.app.tar.gz.sig',
        'GitGT_0.1.10_universal.dmg',
      ],
    )
    assert.equal(readFileSync(join(output, 'GitGT_universal.app.tar.gz'), 'utf8'), 'archive')
    assert.equal(readFileSync(join(output, 'GitGT_universal.app.tar.gz.sig'), 'utf8'), 'signature')
    assert.equal(readFileSync(join(output, 'GitGT_0.1.10_universal.dmg'), 'utf8'), 'installer')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('skips tauri-action app directory and stages its signed archive companions', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-release-assets-'))
  try {
    const source = join(root, 'target', 'universal-apple-darwin', 'release', 'bundle', 'macos')
    const app = join(source, 'GitGT.app')
    const archive = app + '.tar.gz'
    const signature = archive + '.sig'
    const installer = join(root, 'GitGT_0.1.10_universal.dmg')
    const output = join(root, 'release-assets')
    mkdirSync(app, { recursive: true })
    writeFileSync(archive, 'archive')
    writeFileSync(signature, 'signature')
    writeFileSync(installer, 'installer')

    assert.deepEqual(
      stageReleaseArtifacts([installer, app], output, { target: 'universal-apple-darwin' }),
      [
        'GitGT_0.1.10_universal.dmg',
        'GitGT_universal.app.tar.gz',
        'GitGT_universal.app.tar.gz.sig',
      ],
    )
    assert.equal(readFileSync(join(output, 'GitGT_universal.app.tar.gz'), 'utf8'), 'archive')
    assert.equal(readFileSync(join(output, 'GitGT_universal.app.tar.gz.sig'), 'utf8'), 'signature')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('rejects incomplete, empty, duplicate, directory and symlink artifacts before copying', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-release-assets-'))
  try {
    const first = join(root, 'one', 'same.zip')
    const second = join(root, 'two', 'same.zip')
    const empty = join(root, 'empty.zip')
    const output = join(root, 'output')
    mkdirSync(join(root, 'one'))
    mkdirSync(join(root, 'two'))
    writeFileSync(first, 'one')
    writeFileSync(second, 'two')
    writeFileSync(empty, '')

    assert.throws(() => stageReleaseArtifacts([], output), /did not report/)
    assert.throws(() => stageReleaseArtifacts([first, second], output), /duplicate/)
    assert.throws(() => stageReleaseArtifacts([empty], output), /regular files/)
    assert.throws(() => stageReleaseArtifacts([root], output), /files or a macOS app bundle/)
    assert.deepEqual(
      stageReleaseArtifacts([first], output),
      ['same.zip'],
      'a rejected set must not leave a partial destination',
    )
    assert.throws(() => stageReleaseArtifacts([first], output), /already exists|EEXIST/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('refuses a reported app bundle without both updater archive and signature', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-release-assets-'))
  try {
    const app = join(root, 'GitGT.app')
    const output = join(root, 'release-assets')
    mkdirSync(app)
    assert.throws(
      () => stageReleaseArtifacts([app], output, { target: 'universal-apple-darwin' }),
      /missing its signed updater archive/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
