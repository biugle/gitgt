import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isMain } from './is-main.mjs'
import { minifySync } from 'vite'

export function minifyThemeBoot(source, filename = 'theme-boot.js') {
  const result = minifySync(filename, source)
  if (result.errors.length) throw new Error(result.errors.map((error) => error.message).join('\n'))
  return result.code
}

if (isMain(import.meta)) {
  const path = resolve('dist/theme-boot.js')
  const source = readFileSync(path, 'utf8')
  writeFileSync(path, minifyThemeBoot(source, path))
}
