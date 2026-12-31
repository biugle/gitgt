import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test('script entry points distinguish direct execution from similarly named importers through path aliases', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'gitgt-entry-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const source = mkdtempSync(join(dir, 'source-'))
  const alias = join(dir, 'work tree')
  symlinkSync(source, alias, 'junction')
  copyFileSync(join(import.meta.dirname, 'is-main.mjs'), join(source, 'is-main.mjs'))
  writeFileSync(
    join(source, 'entry.mjs'),
    `
    import { isMain } from './is-main.mjs'
    console.log(JSON.stringify([isMain(import.meta), isMain({ filename: import.meta.filename })]))
  `,
  )
  writeFileSync(join(source, 'other-entry.mjs'), "import './entry.mjs'")
  for (const root of [source, alias]) {
    for (const [name, direct] of [
      ['entry.mjs', true],
      ['other-entry.mjs', false],
    ]) {
      const value = execFileSync(process.execPath, [join(root, name)], { encoding: 'utf8' })
      assert.deepEqual(JSON.parse(value), [direct, direct])
    }
  }
})
