import { packValues, unpackValues } from '../../../shared/catalog.ts'
import { en } from './messages/en.ts'
import type { Locale, Messages } from './types.ts'

// Build and runtime use the same lazy sources. Each module exports one catalog.
export const catalogLoaders: Record<
  Exclude<Locale, 'en'>,
  () => Promise<Record<string, Messages>>
> = {
  'zh-CN': () => import('./messages/zh-CN.ts'),
  'zh-TW': () => import('./messages/zh-TW.ts'),
  ja: () => import('./messages/ja.ts'),
  ko: () => import('./messages/ko.ts'),
  es: () => import('./messages/es.ts'),
  ru: () => import('./messages/ru.ts'),
  fr: () => import('./messages/fr.ts'),
}

// English already ships with Git. Only translated values need to cross the
// lazy chunk boundary, in English key order regardless of source ordering.
export function packCatalog(messages: Messages): string[] {
  return packValues(en, messages)
}

export function unpackCatalog(values: string[]): Messages {
  return unpackValues(en, values)
}
