import '../shared/checkbox.css'
import { escapeHtml } from '../lib/settings'
import { translate, type Key } from '../i18n'
import { icon } from '../lib/icons'
import type { Locale } from '../shared/locale'
export const h = escapeHtml
export function row(label: string, control: string, _hint = ''): string {
  return `<div class="setting-row"><div class="setting-label"><span>${label}</span></div>${control}</div>`
}
export function translator(locale: Locale) {
  return (key: Key, params?: Record<string, string>) => translate(locale, key, params)
}

export function checkbox(name: string, value: string, checked = false, label = ''): string {
  return `<span class="checkbox-control"><input type="checkbox" name="${h(name)}" value="${h(value)}" ${checked ? 'checked' : ''} ${label ? `aria-label="${h(label)}"` : ''}>${icon('check', 10).replace('<svg ', '<svg class="checkbox-mark" ')}</span>`
}
