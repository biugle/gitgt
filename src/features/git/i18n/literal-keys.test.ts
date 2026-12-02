// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { hasMessage } from './index'
it('provides display text for every literal Git UI translation key', () => {
  const missing: string[] = []
  const scan = (directory: string) => {
    for (const item of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, item.name)
      if (item.isDirectory()) {
        if (item.name !== 'i18n') scan(file)
      } else if (/\.(ts|tsx)$/.test(file) && !file.includes('.test.')) {
        for (const match of readFileSync(file, 'utf8').matchAll(/\b(?:t|tp)\(\s*(['"])([^'"]+)\1/g))
          if (!hasMessage(match[2])) missing.push(`${file}: ${match[2]}`)
      }
    }
  }
  scan(fileURLToPath(new URL('..', import.meta.url)))
  expect(missing).toEqual([])
})
