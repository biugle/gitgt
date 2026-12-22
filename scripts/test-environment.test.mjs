import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { withTestEnvironment } from './testing/environment.mjs'

test('test processes use private temporary data and deterministic Git config on success and failure', async () => {
  const inherited = {
    PATH: 'path',
    GIT_DIR: 'real-repo',
    git_config_value_0: 'master',
    GIT_TRACE2_EVENT: 'real-log',
    TMPDIR: 'user-files',
  }
  for (const fail of [false, true]) {
    let root
    const run = withTestEnvironment(async (env, temporary) => {
      root = temporary
      assert.equal(env.PATH, inherited.PATH)
      assert.equal(env.GIT_DIR, undefined)
      assert.equal(env.git_config_value_0, undefined)
      assert.equal(env.GIT_TRACE2_EVENT, undefined)
      assert.equal(env.GIT_CONFIG_VALUE_0, 'main')
      assert.equal(env.GIT_CONFIG_NOSYSTEM, '1')
      assert.equal(readFileSync(env.GIT_CONFIG_GLOBAL, 'utf8'), '')
      assert.equal(env.TMPDIR, temporary)
      assert.equal(env.TMP, temporary)
      assert.equal(env.TEMP, temporary)
      writeFileSync(join(temporary, 'abandoned-test-script'), 'data')
      if (fail) throw new Error('fixture failed')
    }, inherited)
    if (fail) await assert.rejects(run, /fixture failed/)
    else await run
    assert.equal(existsSync(root), false)
    assert.equal(inherited.GIT_DIR, 'real-repo')
  }
})
