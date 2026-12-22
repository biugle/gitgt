import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { runChild } from '../run-child.mjs'
import { withTestEnvironment } from './environment.mjs'

const mode = process.argv[2]
const args = process.argv.slice(3).filter((argument) => argument !== '--')
await withTestEnvironment(async (env) => {
  if (mode === 'rust') {
    const threads = args.some((argument) => /^--test-threads(?:=|$)/.test(argument))
      ? []
      : ['--test-threads=4']
    await runChild(
      'cargo',
      ['test', '--manifest-path', 'src-tauri/Cargo.toml', '--', ...threads, ...args],
      { env },
    )
  } else if (mode === 'frontend') {
    await runChild(
      process.execPath,
      [resolve('node_modules/vitest/vitest.mjs'), 'run', '--maxWorkers=1', ...args],
      { env },
    )
    const tests = readdirSync('scripts')
      .filter((name) => name.endsWith('.test.mjs'))
      .map((name) => resolve('scripts', name))
    await runChild(process.execPath, ['--test', ...tests], { env })
  } else {
    throw new Error('Choose frontend or rust tests')
  }
})
