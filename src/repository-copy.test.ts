import { expect, it, vi } from 'vitest'
import {
  repositoryCatalogs,
  loadRepositoryCatalog,
  repositoryText,
  type RepositoryKey,
} from './repository-copy'
import { LOCALES } from './shared/locale'
it('loads all repository catalogs with identical semantic keys and nonempty translated values', async () => {
  await Promise.all(LOCALES.map((locale) => loadRepositoryCatalog(locale.id)))
  const chinese = repositoryCatalogs['zh-CN']
  expect(chinese).toBeDefined()
  if (!chinese) throw new Error('Chinese repository catalog did not load')
  const keys = Object.keys(chinese) as RepositoryKey[]
  expect(keys.length).toBeGreaterThan(40)
  for (const locale of LOCALES) {
    const catalog = repositoryCatalogs[locale.id]
    expect(catalog).toBeDefined()
    if (!catalog) throw new Error(`Missing ${locale.id} repository catalog`)
    expect(Object.keys(catalog).sort()).toEqual([...keys].sort())
    for (const key of keys) {
      expect(key).toMatch(/[\u3400-\u9fff]/)
      expect(catalog[key].length).toBeGreaterThan(0)
      expect(repositoryText(locale.id, key)).toBe(catalog[key])
    }
  }
  expect(repositoryText('en', '新增仓库')).toBe('Add repository')
  expect(repositoryText('zh-TW', '新增仓库')).toBe('新增倉庫')
})
it('returns the same complete catalog for concurrent requests', async () => {
  vi.resetModules()
  const lazy = await import('./repository-copy')
  expect(Object.keys(lazy.repositoryCatalogs)).toEqual(['en'])
  const first = lazy.loadRepositoryCatalog('ru'),
    second = lazy.loadRepositoryCatalog('ru')
  expect(first).toBe(second)
  expect(await first).toBe(await second)
  expect(lazy.repositoryText('ru', '仓库')).toBe('Репозитории')
})
