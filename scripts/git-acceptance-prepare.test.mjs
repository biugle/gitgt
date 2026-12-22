import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const prepareScript = join(root, 'scripts', 'git-acceptance-prepare.py')

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  return result.stdout.trim()
}

test('Git acceptance preparation works with explicit bare-repository trust', () => {
  const testRoot = realpathSync(mkdtempSync(join(tmpdir(), 'gitgt-acceptance-prepare-test-')))
  const source = join(testRoot, 'source')
  let fixtureRoot
  try {
    mkdirSync(source)
    run('git', ['init', source])
    run('git', ['-C', source, 'config', 'user.name', 'GitGT acceptance'])
    run('git', ['-C', source, 'config', 'user.email', 'acceptance@example.invalid'])
    writeFileSync(join(source, 'README.md'), 'isolated acceptance fixture\n')
    run('git', ['-C', source, 'add', 'README.md'])
    run('git', ['-C', source, 'commit', '-m', 'fixture baseline'])

    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' }
    const configCount = Number(env.GIT_CONFIG_COUNT ?? 0)
    env.GIT_CONFIG_COUNT = String(configCount + 1)
    env[`GIT_CONFIG_KEY_${configCount}`] = 'safe.bareRepository'
    env[`GIT_CONFIG_VALUE_${configCount}`] = 'explicit'
    const python = process.platform === 'win32' ? 'python' : 'python3'
    const result = spawnSync(python, [prepareScript, source, '--scratch', testRoot], {
      cwd: root,
      encoding: 'utf8',
      env,
    })
    assert.equal(result.status, 0, result.stderr || result.stdout)
    const manifest = JSON.parse(result.stdout)
    fixtureRoot = manifest.root
    assert.ok(resolve(fixtureRoot).startsWith(resolve(testRoot) + sep))

    assert.equal(run('git', ['-C', manifest.repository, 'status', '--porcelain']), '')
    assert.equal(
      run('git', ['-C', manifest.repository, 'remote', 'get-url', 'origin']),
      manifest.origin,
    )
  } finally {
    const tempRoot = realpathSync(tmpdir()) + sep
    for (const path of [fixtureRoot, testRoot]) {
      if (!path) continue
      const candidate = resolve(path)
      assert.ok(
        candidate.startsWith(tempRoot),
        `refusing to remove non-temporary path: ${candidate}`,
      )
      rmSync(candidate, { recursive: true, force: true })
    }
  }
})
