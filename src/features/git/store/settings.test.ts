import { afterEach, expect, it } from 'vitest'
import { receiveGitSettings, resolveGitLocale, useSettings } from './settings'
import { applyLocale, currentLocale, awaitCatalog, t } from '../i18n'
afterEach(() => applyLocale('en'))
it('uses the separate Git language without changing the shell language', async () => {
  await awaitCatalog('zh-CN')
  document.documentElement.lang = 'en'
  receiveGitSettings({ locale: 'en', gitLocale: 'zh-CN' })
  expect(currentLocale()).toBe('zh-CN')
  expect(t('git.section.staged')).toBe('已暂存文件')
  expect(useSettings.getState().gitLocale).toBe('zh-CN')
  expect(document.documentElement.lang).toBe('en')
})
it('follows application language only without an explicit Git override', async () => {
  await awaitCatalog('fr')
  receiveGitSettings({ locale: 'fr', gitLocale: 'system' })
  expect(currentLocale()).toBe('fr')
  expect(t('common.cancel')).toBe('Annuler')
  receiveGitSettings({ locale: 'en', gitLocale: 'fr' })
  expect(currentLocale()).toBe('fr')
  expect(resolveGitLocale({ locale: 'en', gitLocale: 'future-locale' })).toBe('en')
  receiveGitSettings({ locale: 'en', lightweightMode: true })
  expect(currentLocale()).toBe('en')
  expect(useSettings.getState().lightweightMode).toBe(false)
})
