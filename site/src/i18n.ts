import { interpolate, type Locale } from '../../src/shared/locale.ts'
import { catalog as en } from './messages/en.ts'
export type Key = keyof typeof en
export type Catalog = Record<Key, string>
// English is already available on every page. Keep the same key order for
// each lazily loaded production translation, regardless of its source order.
const keys = Object.keys(en) as Key[]
export function packCatalog(catalog: Catalog): string[] {
  return keys.map((key) => {
    if (!catalog[key]) throw new Error(`Missing website translation for ${key}`)
    return catalog[key]
  })
}
export function unpackCatalog(values: string[]): Catalog {
  return Object.fromEntries(keys.map((key, index) => [key, values[index]])) as Catalog
}
export const catalogs: Partial<Record<Locale, Catalog>> = { en }
const loaders = {
  'zh-CN': () => import('./messages/zh-CN.ts'),
  'zh-TW': () => import('./messages/zh-TW.ts'),
  ja: () => import('./messages/ja.ts'),
  ko: () => import('./messages/ko.ts'),
  ru: () => import('./messages/ru.ts'),
  fr: () => import('./messages/fr.ts'),
  es: () => import('./messages/es.ts'),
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
