import { interpolate, type Locale } from './shared/locale.ts'
import { catalog as en } from './i18n-catalogs/en.ts'
import type { catalog as zh } from './i18n-catalogs/zh-CN.ts'
export type Key = keyof typeof zh
export type ShellCatalog = Record<Key, string>
/** English fallback is eager; only the system or explicitly selected language is loaded. */
export const catalogs: Partial<Record<Locale, ShellCatalog>> = { en }
const loaders: Record<Exclude<Locale, 'en'>, () => Promise<{ catalog: ShellCatalog }>> = {
  'zh-CN': () => import('./i18n-catalogs/zh-CN.ts'),
  'zh-TW': () => import('./i18n-catalogs/zh-TW.ts'),
  ja: () => import('./i18n-catalogs/ja.ts'),
  ko: () => import('./i18n-catalogs/ko.ts'),
  ru: () => import('./i18n-catalogs/ru.ts'),
  fr: () => import('./i18n-catalogs/fr.ts'),
  es: () => import('./i18n-catalogs/es.ts'),
}
const pending = new Map<Locale, Promise<ShellCatalog>>()
/** Await before painting a locale. Failed imports stay retryable and never replace a loaded catalog. */
export function loadShellCatalog(locale: Locale): Promise<ShellCatalog> {
  const loaded = catalogs[locale]
  if (loaded) return Promise.resolve(loaded)
  const existing = pending.get(locale)
  if (existing) return existing
  const loading = loaders[locale as Exclude<Locale, 'en'>]()
    .then(({ catalog }) => {
      catalogs[locale] = catalog
      return catalog
    })
    .finally(() => pending.delete(locale))
  pending.set(locale, loading)
  return loading
}
export function translate(locale: Locale, key: Key, params: Record<string, string> = {}): string {
  return interpolate((catalogs[locale] ?? en)[key], params)
}
