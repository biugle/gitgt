import { expect, it, vi } from 'vitest'
import { catalogs, loadShellCatalog, translate, type Key } from './i18n'
import { LOCALES } from './shared/locale'
it('loads full Chinese semantic catalogs and preserves placeholders in every supported language', async () => {
  await Promise.all(LOCALES.map((locale) => loadShellCatalog(locale.id)))
  const chinese = catalogs['zh-CN']
  expect(chinese).toBeDefined()
  if (!chinese) throw new Error('Chinese shell catalog did not load')
  const keys = Object.keys(chinese) as Key[]
  expect(keys.length).toBeGreaterThan(90)
  for (const key of keys) expect(key).toMatch(/[\u3400-\u9fff]/)
  for (const locale of LOCALES) {
    const catalog = catalogs[locale.id]
    expect(catalog).toBeDefined()
    if (!catalog) throw new Error(`Missing ${locale.id} catalog`)
    expect(Object.keys(catalog).sort()).toEqual([...keys].sort())
    for (const key of keys)
      expect(catalog[key].match(/\{\w+\}/g) ?? []).toEqual(chinese[key].match(/\{\w+\}/g) ?? [])
  }
  expect(translate('en', '欢迎使用', { name: 'GitGT' })).toBe('Welcome to GitGT')
  expect(translate('ja', '欢迎使用', { name: 'GitGT' })).toBe('GitGT へようこそ')
})
it('coalesces concurrent imports and synchronously translates a loaded locale', async () => {
  vi.resetModules()
  const lazy = await import('./i18n')
  expect(Object.keys(lazy.catalogs)).toEqual(['en'])
  const first = lazy.loadShellCatalog('fr'),
    second = lazy.loadShellCatalog('fr')
  expect(first).toBe(second)
  expect(await first).toBe(await second)
  expect(lazy.translate('fr', '设置')).toBe('Réglages')
})
