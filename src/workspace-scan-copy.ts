import { catalog as en } from './workspace-scan-messages/en'
import type { Locale } from './lib/settings'
export type ScanCatalog = Record<keyof typeof en, string>
const loaders: Record<Exclude<Locale, 'en'>, () => Promise<{ catalog: ScanCatalog }>> = {
  'zh-CN': () => import('./workspace-scan-messages/zh-CN'),
  'zh-TW': () => import('./workspace-scan-messages/zh-TW'),
  ja: () => import('./workspace-scan-messages/ja'),
  ko: () => import('./workspace-scan-messages/ko'),
  fr: () => import('./workspace-scan-messages/fr'),
  es: () => import('./workspace-scan-messages/es'),
  ru: () => import('./workspace-scan-messages/ru'),
}
export async function scanCatalog(locale: Locale): Promise<ScanCatalog> {
  return locale === 'en' ? en : (await loaders[locale]()).catalog
}
