import { afterEach, expect, it } from 'vitest'
import { receiveGitSettings, useSettings } from './settings'
import { applyLocale, currentLocale, awaitCatalog, t } from '../i18n'
afterEach(() => applyLocale('en'))
it('has one language source and ignores an obsolete Git language override', async () => {
  await awaitCatalog('en')
  receiveGitSettings({ locale: 'en', gitLocale: 'zh-CN' })
  expect(currentLocale()).toBe('en')
  expect(t('git.section.staged')).toBe('Staged files')
  expect(useSettings.getState()).not.toHaveProperty('gitLocale')
})
it('updates a mounted Git view when application language changes', async () => {
  await awaitCatalog('fr')
  receiveGitSettings({ locale: 'fr', gitLocale: 'zh-CN' })
  expect(currentLocale()).toBe('fr')
  expect(t('common.cancel')).toBe('Annuler')
  receiveGitSettings({ locale: 'en', gitLocale: 'fr' })
  expect(currentLocale()).toBe('en')
})
