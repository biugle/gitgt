import { en } from './messages/en.ts'
import type { Locale, Messages } from './types'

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
  const keys = Object.keys(en)
  if (Object.keys(messages).length !== keys.length) throw new Error('Invalid Git translation count')
  return keys.map((key) => {
    if (!messages[key]) throw new Error(`Missing Git translation for ${key}`)
    return messages[key]
  })
}

export function unpackCatalog(values: string[]): Messages {
  const keys = Object.keys(en)
  if (values.length !== keys.length) throw new Error('Invalid Git translation count')
  const messages: Messages = {}
  for (let i = 0; i < keys.length; i++) messages[keys[i]] = values[i]
  return messages
}
