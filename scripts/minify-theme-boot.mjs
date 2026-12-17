import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { minifySync } from 'vite'

export function minifyThemeBoot(source, filename = 'theme-boot.js') {
  const result = minifySync(filename, source)
  if (result.errors.length) throw new Error(result.errors.map((error) => error.message).join('\n'))
  return result.code
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const path = resolve('dist/theme-boot.js')
  const source = readFileSync(path, 'utf8')
  writeFileSync(path, minifyThemeBoot(source, path))
}
