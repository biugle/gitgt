export const LOCALES = [
  { id: 'zh-CN', label: '简体中文' },
  { id: 'zh-TW', label: '繁體中文' },
  { id: 'en', label: 'English' },
  { id: 'ja', label: '日本語' },
  { id: 'ko', label: '한국어' },
  { id: 'ru', label: 'Русский' },
  { id: 'fr', label: 'Français' },
  { id: 'es', label: 'Español' },
] as const
export type Locale = (typeof LOCALES)[number]['id']
function localeFromTag(value: unknown): Locale | undefined {
  if (typeof value !== 'string') return
  const normalized = value.toLowerCase().replaceAll('_', '-')
  const exact = LOCALES.find((locale) => locale.id.toLowerCase() === normalized)
  if (exact) return exact.id
  if (/^zh-(tw|hk|mo|hant)(-|$)/.test(normalized)) return 'zh-TW'
  const base = normalized.split('-')[0]
  return LOCALES.find((locale) => locale.id.toLowerCase().split('-')[0] === base)?.id
}
export function systemLocale(
  languages: readonly string[] = typeof navigator === 'undefined'
    ? []
    : navigator.languages?.length
      ? navigator.languages
      : [navigator.language],
): Locale {
  for (const language of languages) {
    const match = localeFromTag(language)
    if (match) return match
  }
  return LOCALES[0].id
}
export function normalizeLocale(value: unknown): Locale {
  return localeFromTag(value) ?? systemLocale()
}
export function interpolate(value: string, params: Record<string, string> = {}): string {
  return value.replace(/\{(\w+)\}/g, (_, name: string) => params[name] ?? `{${name}}`)
}
