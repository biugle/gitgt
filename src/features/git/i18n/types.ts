/**
 * Supported locales; the order is the order in settings (English first, then by script: zh-CN / zh-TW → ja → ko → es).
 * Adding a language takes three steps: add `messages/<locale>.ts`, add the id to `LOCALES`, add its endonym to `LOCALE_LABELS`.
 */
export type Locale = 'en' | 'zh-CN' | 'zh-TW' | 'ja' | 'ko' | 'es' | 'ru' | 'fr'
export const LOCALES = [
  'en',
  'zh-CN',
  'zh-TW',
  'ja',
  'ko',
  'ru',
  'fr',
  'es',
] as const satisfies readonly Locale[]

export const DEFAULT_LOCALE: Locale = 'en'

/** Display name in settings / the language switcher: always the language's own endonym so users can find theirs */
export const LOCALE_LABELS: Record<Locale, string> = {
  en: 'English',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  ja: '日本語',
  ko: '한국어',
  es: 'Español',
  ru: 'Русский',
  fr: 'Français',
}

/** English names of the locales (for aria labels and hints) */
export const LOCALE_ENGLISH_NAMES: Record<Locale, string> = {
  en: 'English',
  'zh-CN': 'Chinese (Simplified)',
  'zh-TW': 'Chinese (Traditional)',
  ja: 'Japanese',
  ko: 'Korean',
  es: 'Spanish',
  ru: 'Russian',
  fr: 'French',
}

/** Dynamic Git/error keys are checked against the complete English schema in the source gate. */
export type MessageKey = string

/** Per-language catalogs must pass key and placeholder parity against English. */
export type Messages = Record<MessageKey, string>

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
}
