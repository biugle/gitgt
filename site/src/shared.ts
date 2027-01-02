import {
  aoraRepository,
  name as productName,
  repository as productRepository,
  identifier as productIdentifier,
} from '../../app.config.json'
import { LOCALES, normalizeLocale, type Locale } from '../../src/shared/locale'
import type { Theme } from '../../src/lib/settings'
import { escapeHtml } from '../../src/shared/html'
import { icon } from './icons'
import { translate, type Key } from './i18n'
import { normalizeRepository, githubIcon, starIcon } from './github'
import { relatedProject } from '../site.config.json'
export const repository = normalizeRepository(
  import.meta.env.VITE_PUBLIC_REPOSITORY || productRepository,
)
export const name = productName
export function aoraLink(label: string) {
  return `<a href="https://github.com/${h(aoraRepository)}" target="_blank" rel="noopener noreferrer">${h(label)}</a>`
}
export const h = escapeHtml
export const storageKey = `${productIdentifier}.website.locale`
export const themeKey = `${productIdentifier}.website.theme`
export function readLocale(): Locale {
  try {
    return normalizeLocale(localStorage.getItem(storageKey))
  } catch {
    return normalizeLocale(undefined)
  }
}
export function readTheme(): Theme {
  try {
    const value = localStorage.getItem(themeKey)
    if (value === 'light' || value === 'dark') return value
  } catch {
    /* System appearance remains available without storage. */
  }
  return 'system'
}
function savePreference(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* The current page remains usable without storage. */
  }
}
export const saveLocale = (locale: Locale) => savePreference(storageKey, locale)
export const saveTheme = (theme: Theme) => savePreference(themeKey, theme)
export function applyTheme(theme: Theme, systemDark: boolean): void {
  document.documentElement.dataset.theme =
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
}
export function nextTheme(theme: Theme): Theme {
  return theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system'
}
export function pageTranslator(locale: Locale) {
  return (key: Key, values?: Record<string, string>) => translate(locale, key, values)
}
export function header(locale: Locale, theme: Theme = 'system', stars?: number): string {
  const t = pageTranslator(locale)
  const themeLabel: Key = theme === 'system' ? '跟随系统' : theme === 'light' ? '浅色' : '深色'
  const source = repository
    ? `<a class="repository-link" href="https://github.com/${h(repository)}" aria-label="${h(t('查看仓库'))}" target="_blank" rel="noopener noreferrer">${githubIcon}<span>GitHub</span><span class="repository-stars"  title="${h(t('仓库收藏数', { count: String(stars ?? '—') }))}">${starIcon}<span data-star-count>${stars === undefined ? '—' : new Intl.NumberFormat(locale, { notation: 'compact' }).format(stars)}</span></span></a>`
    : ''
  return `<header class="site-header"><a class="wordmark" href="./index.html">${icon('gitgt', 24)}<span>${h(name)}</span></a><nav aria-label="${h(t('导航'))}"><a href="#home">${h(t('主页'))}</a><a href="#download">${h(t('下载'))}</a><a href="#changelog">${h(t('更新日志'))}</a><a href="#qa">${h(t('常见问题'))}</a></nav><div class="header-tools">${source}<button class="icon-link theme-toggle" data-site-theme aria-label="${h(t('切换主题', { theme: t(themeLabel) }))}" title="${h(t(themeLabel))}">${icon(theme === 'system' ? 'monitor' : theme === 'light' ? 'sun' : 'moon', 18)}</button><select data-site-locale aria-label="${h(t('语言'))}">${LOCALES.map((item) => `<option value="${item.id}" ${locale === item.id ? 'selected' : ''}>${item.label}</option>`).join('')}</select></div></header>`
}
export function footer(locale: Locale): string {
  const t = pageTranslator(locale)
  return `<footer class="site-footer"><a class="wordmark" href="./index.html">${icon('gitgt', 20)}${h(name)}</a><a href="https://github.com/${h(repository || 'biugle/gitgt')}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">${h(t('使用许可'))}</a><a href="${h(relatedProject.url)}" target="_blank" rel="noopener noreferrer">${h(t('了解关联项目', { name: relatedProject.name }))}</a>${aoraLink('AoraBot')}<a href="https://linux.do/" target="_blank" rel="noopener noreferrer">LINUX DO</a>${repository ? `<a href="https://github.com/${h(repository)}/releases" target="_blank" rel="noopener noreferrer">${h(t('所有版本'))}</a><a href="https://github.com/${h(repository)}/issues" target="_blank" rel="noopener noreferrer">${h(t('反馈问题'))}</a>` : ''}</footer>`
}
export function setLanguage(locale: Locale): void {
  document.documentElement.lang = locale
}
