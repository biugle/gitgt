import { currentLocale } from '../i18n'
import { formatTimestamp } from '../../../shared/date-format'

export function shortSha(sha: string): string {
  return sha.slice(0, 7)
}

/** Absolute local date/time for tooltips; empty for a missing timestamp */
export function absoluteTime(unixSeconds: number, locale?: string): string {
  if (!unixSeconds) return ''
  const date = new Date(unixSeconds * 1000)
  if (Number.isNaN(date.getTime())) return ''
  return formatTimestamp(date.getTime(), locale ?? currentLocale())
}
