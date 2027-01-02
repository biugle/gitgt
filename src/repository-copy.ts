import type { Locale } from './shared/locale.ts'
import { catalog as en } from './repository-catalogs/en.ts'
import type { catalog as zh } from './repository-catalogs/zh-CN.ts'
export type RepositoryKey = keyof typeof zh
export type RepositoryCatalog = Record<RepositoryKey, string>
export const repositoryCatalogs: Partial<Record<Locale, RepositoryCatalog>> = { en }
const loaders: Record<Exclude<Locale, 'en'>, () => Promise<{ catalog: RepositoryCatalog }>> = {
  'zh-CN': () => import('./repository-catalogs/zh-CN.ts'),
  'zh-TW': () => import('./repository-catalogs/zh-TW.ts'),
  ja: () => import('./repository-catalogs/ja.ts'),
  ko: () => import('./repository-catalogs/ko.ts'),
  ru: () => import('./repository-catalogs/ru.ts'),
  fr: () => import('./repository-catalogs/fr.ts'),
  es: () => import('./repository-catalogs/es.ts'),
}
const pending = new Map<Locale, Promise<RepositoryCatalog>>()
export function loadRepositoryCatalog(locale: Locale): Promise<RepositoryCatalog> {
  const loaded = repositoryCatalogs[locale]
  if (loaded) return Promise.resolve(loaded)
  const existing = pending.get(locale)
  if (existing) return existing
  const loading = loaders[locale as Exclude<Locale, 'en'>]()
    .then(({ catalog }) => {
      repositoryCatalogs[locale] = catalog
      return catalog
    })
    .finally(() => pending.delete(locale))
  pending.set(locale, loading)
  return loading
}
/** The shell awaits catalog loading before repainting; failures retain the English fallback. */
export function repositoryText(locale: Locale, key: RepositoryKey): string {
  return (repositoryCatalogs[locale] ?? en)[key]
}
