import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
const presets = JSON.parse(
  readFileSync(new URL('../src/features/git/lib/gitActionDefaults.json', import.meta.url)),
)
test('all three platform presets execute inside an isolated repository with a local-only origin', () => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-actions-test-'))
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_CONFIG_SYSTEM: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
  }
  const git = (...args) =>
    execFileSync('git', ['-C', root, ...args], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  const run = (id) => {
    const source = presets.defaults.find((preset) => preset.id === id)[
      process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux'
    ]
    if (process.platform === 'win32') {
      const file = join(root, 'preset.cmd')
      writeFileSync(file, source)
      execFileSync('cmd.exe', ['/D', '/S', '/C', file], { cwd: root, env, stdio: 'pipe' })
    } else execFileSync('/bin/sh', ['-c', source], { cwd: root, env, stdio: 'pipe' })
  }
  try {
    git('init', '-q', '-b', 'main')
    git('config', 'user.name', 'Actions test')
    git('config', 'user.email', 'actions@example.invalid')
    git('config', 'core.hooksPath', '.git/no-hooks')
    writeFileSync(join(root, 'file.txt'), 'base\n')
    git('add', 'file.txt')
    git('commit', '-qm', 'base')
    const base = git('rev-parse', 'HEAD').trim()
    writeFileSync(join(root, 'file.txt'), 'second\n')
    git('commit', '-qam', 'second')
    run('reset-previous')
    assert.equal(git('rev-parse', 'HEAD').trim(), base)
    assert.match(git('diff', '--name-only'), /file.txt/)
    git('reset', '--hard', 'HEAD')
    writeFileSync(join(root, 'file.txt'), 'stash content\n')
    git('stash', 'push', '-qm', 'saved')
    run('apply-stash')
    assert.equal(readFileSync(join(root, 'file.txt'), 'utf8'), 'stash content\n')
    assert.match(git('stash', 'list'), /saved/)
    git('reset', '--hard', 'HEAD')
    const origin = join(root, 'origin.git')
    git('init', '--bare', '-q', origin)
    git('remote', 'add', 'origin', origin)
    git('push', '-q', 'origin', 'main')
    git('tag', 'shared')
    git('push', '-q', 'origin', 'refs/tags/shared')
    git('tag', 'stale-local')
    git('tag', '-d', 'shared')
    run('async-tags')
    assert.deepEqual(git('tag', '--list').trim().split('\n'), ['shared'])
    assert.equal(git('remote', 'get-url', '--push', 'origin').trim(), origin)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
