import './configuration-dialog.css'
import { escapeHtml as h, type Preferences } from './lib/settings'
import { translate } from './i18n'
import { repositoryText } from './repository-copy'
import { THEME_LABELS } from './views/settings-labels'
import { LOCALES } from './shared/locale'
import { checkbox } from './views/controls'
export function configurationDialog(
  locale: Preferences['locale'],
  candidate: Preferences | null,
  reset: boolean,
  git: boolean,
): string {
  if (!candidate && !reset) return ''
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key)
  return `<dialog id="configuration-dialog" aria-labelledby="configuration-dialog-title"><h2 id="configuration-dialog-title">${h(t(reset ? '恢复确认' : '导入预览'))}</h2><p>${h(t(reset ? '恢复说明' : '导入确认说明'))}</p>${git ? `<label class="checkbox-label import-git">${checkbox('importGit', 'on', true, repositoryText(locale, '导入Git偏好'))}${h(repositoryText(locale, '导入Git偏好'))}</label>` : ''}${candidate ? `<dl class="import-summary"><dt>${h(t('主题'))}</dt><dd>${h(t(THEME_LABELS[candidate.theme]))}</dd><dt>${h(t('语言'))}</dt><dd>${h(LOCALES.find((item) => item.id === candidate.locale)!.label)}</dd><dt>${h(t('字体大小'))}</dt><dd>${candidate.fontSize}px</dd></dl>` : ''}<div class="dialog-actions"><button class="button secondary" data-dialog-cancel>${h(t('取消'))}</button><button class="button primary" data-dialog-apply>${h(t(reset ? '确认恢复' : '应用配置'))}</button></div></dialog>`
}
