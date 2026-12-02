import { expect, it } from 'vitest'
import { normalizeLocale, systemLocale } from './locale'

it('matches supported regional languages and distinguishes traditional Chinese', () => {
  for (const [input, expected] of [
    ['zh-Hant-HK', 'zh-TW'],
    ['zh_TW', 'zh-TW'],
    ['zh-Hans-SG', 'zh-CN'],
    ['en-AU', 'en'],
    ['ja-JP', 'ja'],
    ['ko-KR', 'ko'],
    ['ru-RU', 'ru'],
    ['fr-CA', 'fr'],
    ['es-MX', 'es'],
  ]) {
    expect(systemLocale([input])).toBe(expected)
    expect(normalizeLocale(input)).toBe(expected)
  }
  expect(systemLocale(['de-DE', 'es-AR', 'en-US'])).toBe('es')
})
