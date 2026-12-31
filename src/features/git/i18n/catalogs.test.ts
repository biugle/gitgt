import { afterEach, expect, it } from 'vitest'
import { errorText } from '../lib/ipc'
import { en } from './messages/en'
import { zhCN } from './messages/zh-CN'
import { zhTW } from './messages/zh-TW'
import { ja } from './messages/ja'
import { ko } from './messages/ko'
import { ru } from './messages/ru'
import { fr } from './messages/fr'
import { es } from './messages/es'
import { applyLocale, awaitCatalog, t, tp, LOCALES } from './index'
import { relativeTime } from './format'
import { catalogLoaders, packCatalog, unpackCatalog } from './catalogs'
const catalogs = { en, 'zh-CN': zhCN, 'zh-TW': zhTW, ja, ko, ru, fr, es }
const placeholders = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort()
afterEach(() => {
  applyLocale('en')
})
it('has one complete independent catalog per language with English key and placeholder parity', () => {
  const keys = Object.keys(en).sort()
  expect(Object.keys(catalogs).sort()).toEqual([...LOCALES].sort())
  for (const [locale, catalog] of Object.entries(catalogs)) {
    expect(Object.keys(catalog).sort(), locale).toEqual(keys)
    for (const key of keys) {
      expect(catalog[key].trim(), `${locale}:${key}`).not.toBe('')
      for (const form of catalog[key].split(' | '))
        expect(placeholders(form), `${locale}:${key}`).toEqual(placeholders(en[key]))
    }
  }
  for (const text of Object.values(en)) expect(text).not.toMatch(/[\u3400-\u9fff]/)
})
it('restores every lazy Git catalog exactly even when source keys are reordered', async () => {
  for (const locale of LOCALES) {
    if (locale === 'en') continue
    const definitions = Object.values(await catalogLoaders[locale]())
    expect(definitions).toHaveLength(1)
    const reordered = Object.fromEntries(Object.entries(definitions[0]).reverse())
    expect(unpackCatalog(packCatalog(reordered)), locale).toEqual(catalogs[locale])
  }
  expect(() => packCatalog({ ...zhCN, 'git.graph.related': '' })).toThrow()
  expect(() => packCatalog({ ...fr, extra: 'extra' })).toThrow()
  expect(() => unpackCatalog(packCatalog(ja).slice(1))).toThrow()
})
it('reports Git timeouts without guessing a shared deadline in any language', async () => {
  for (const locale of LOCALES) {
    await awaitCatalog(locale)
    applyLocale(locale)
    const message = errorText({ code: 'git.readTimeout', params: {} })
    expect(message, locale).toBe(catalogs[locale]['error.git.readTimeout'])
    expect(message, locale).not.toMatch(/[\d{}]/)
    expect(message, locale).not.toBe(errorText({ code: 'git.readCancelled', params: {} }))
  }
})
it('shows the affected directory and the current operation in removal errors', async () => {
  for (const locale of LOCALES) {
    await awaitCatalog(locale)
    applyLocale(locale)
    const path = 'workspace/module[1]'
    const removal = errorText({ code: 'git.removalLocalFiles', params: { path } })
    expect(removal).toContain(path)
    expect(removal).not.toMatch(/[{}]/)
    for (const operation of ['cherry-pick', 'merge', 'rebase']) {
      const active = errorText({ code: 'git.operationInProgress', params: { operation } })
      expect(active).toContain(operation)
      expect(active).not.toMatch(/[{}]/)
    }
    expect(errorText({ code: 'git.branchDirty', params: {} })).not.toBe(t('common.unknownError'))
  }
})
it('explains Git-flow guard failures without requiring native error parameters', async () => {
  const codes = [
    'git.operationActive',
    'git.dirtyWorktree',
    'git.tagExists',
    'fs.symlinkUnsupported',
  ]
  for (const locale of LOCALES) {
    await awaitCatalog(locale)
    applyLocale(locale)
    for (const code of codes) {
      const message = errorText({ code, params: {} })
      expect(message, code).toBe(catalogs[locale][`error.${code}`])
      expect(message, code).not.toBe(t('common.unknownError'))
      expect(message, code).not.toMatch(/[{}]/)
    }
  }
})
it('uses the selected Git language consistently for dialogs, errors, dates and plural forms', async () => {
  await awaitCatalog('ru')
  document.documentElement.lang = 'en'
  applyLocale('ru')
  expect(t('common.cancel')).toBe('Отмена')
  expect(t('error.git.noRemote')).toBe(ru['error.git.noRemote'])
  expect(tp('git.conflictsCount', 1)).toBe('1 конфликт')
  expect(tp('git.conflictsCount', 2)).toBe('2 конфликта')
  expect(tp('git.conflictsCount', 5)).toBe('5 конфликтов')
  expect(relativeTime(Date.now() / 1000 - 3600)).toMatch(/час/)
  expect(document.documentElement.lang).toBe('en')
  await awaitCatalog('fr')
  applyLocale('fr')
  expect(t('git.section.staged')).toBe('Fichiers indexés')
  expect(t('diff.unified')).toBe('Différence unifiée')
})
it('uses standard Git action names without trailing ellipses in titles and buttons', () => {
  for (const catalog of Object.values(catalogs))
    for (const key of [
      'git.createBranch',
      'git.amendOption',
      'git.graph.pick',
      'git.viewRemote',
      'git.settings.title',
      'git.checkoutAs',
    ])
      expect(catalog[key]).not.toMatch(/(?:…|\.\.\.)$/)
  expect(en['git.amendOption']).toBe('Amend last commit')
  expect(en['git.section.staged']).toBe('Staged files')
  expect(en['git.section.changes']).toBe('Unstaged files')
})

it('translates common Git toolbar labels in Chinese while retaining protocol and product names', () => {
  expect(zhCN['git.graph.commitLabel']).toBe('提交')
  expect(zhCN['git.section.staged']).toBe('已暂存文件')
  expect(zhCN['git.section.changes']).toBe('未暂存文件')
  expect(zhCN['git.tags.title']).toBe('标签')
  expect(zhCN['git.settings.ssh']).toBe('SSH')
})
