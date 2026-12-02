import { interpolate, type Locale } from '../../src/shared/locale'
import { catalog as en } from './messages/en'
export type Key = keyof typeof en
export type Catalog = Record<Key, string>
export const catalogs: Partial<Record<Locale, Catalog>> = { en }
const loaders = {
  'zh-CN': () => import('./messages/zh-CN'),
  'zh-TW': () => import('./messages/zh-TW'),
  ja: () => import('./messages/ja'),
  ko: () => import('./messages/ko'),
  ru: () => import('./messages/ru'),
  fr: () => import('./messages/fr'),
  es: () => import('./messages/es'),
}
const pending = new Map<Locale, Promise<void>>()
export function loadCatalog(locale: Locale): Promise<void> {
  if (catalogs[locale]) return Promise.resolve()
  const active = pending.get(locale)
  if (active) return active
  const loading = loaders[locale as Exclude<Locale, 'en'>]()
    .then(({ catalog }) => {
      catalogs[locale] = catalog
    })
    .finally(() => pending.delete(locale))
  pending.set(locale, loading)
  return loading
}
export function translate(locale: Locale, key: Key, values: Record<string, string> = {}): string {
  return interpolate((catalogs[locale] ?? en)[key], values)
}
