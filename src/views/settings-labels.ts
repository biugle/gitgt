import type { Key } from '../i18n'
import type { Preferences } from '../lib/settings'

export const THEME_LABELS: Record<Preferences['theme'], Key> = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色',
}
