import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export async function withTestEnvironment(task, inherited = process.env) {
  const temporary = mkdtempSync(join(tmpdir(), 'gitgt-tests-'))
  try {
    const globalConfig = join(temporary, 'gitconfig')
    writeFileSync(globalConfig, '')
    // Git's injected config, repository paths, identity, templates and trace destinations
    // must not leak into disposable tests or point a test process at a real worktree.
    const env = Object.fromEntries(
      Object.entries(inherited).filter(([key]) => !/^(GIT_|TMPDIR$|TEMP$|TMP$)/i.test(key)),
    )
    Object.assign(env, {
      GIT_CONFIG_GLOBAL: globalConfig,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'init.defaultBranch',
      GIT_CONFIG_VALUE_0: 'main',
      TMPDIR: temporary,
      TEMP: temporary,
      TMP: temporary,
    })
    return await task(env, temporary)
  } finally {
    rmSync(temporary, { recursive: true, force: true, maxRetries: 3 })
  }
}
