export const DATE_FORMATS = [
  { id: 'system', label: '' },
  { id: 'iso', label: 'yyyy-MM-dd HH:mm:ss' },
  { id: 'ymd', label: 'yyyy/MM/dd HH:mm:ss' },
  { id: 'dmy', label: 'dd/MM/yyyy HH:mm:ss' },
  { id: 'mdy', label: 'MM/dd/yyyy hh:mm:ss a' },
  { id: 'dmy-dot', label: 'dd.MM.yyyy HH:mm:ss' },
] as const
function selectedFormat(): string {
  return document.documentElement.dataset.dateFormat ?? 'system'
}
export function formatTime(value: Date, locale: string, format = selectedFormat()): string {
  if (format === 'system' || !DATE_FORMATS.some((item) => item.id === format))
    return new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  const hour = format === 'mdy' ? value.getHours() % 12 || 12 : value.getHours()
  return `${pad(hour)}:${pad(value.getMinutes())}:${pad(value.getSeconds())}${format === 'mdy' ? (value.getHours() < 12 ? ' AM' : ' PM') : ''}`
}
export function formatTimestamp(
  value: number,
  locale = document.documentElement.lang || 'en',
  format = selectedFormat(),
): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  if (format === 'system' || !DATE_FORMATS.some((item) => item.id === format))
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
  const year = date.getFullYear(),
    month = String(date.getMonth() + 1).padStart(2, '0'),
    day = String(date.getDate()).padStart(2, '0')
  const text =
    format === 'iso'
      ? `${year}-${month}-${day}`
      : format === 'ymd'
        ? `${year}/${month}/${day}`
        : format === 'mdy'
          ? `${month}/${day}/${year}`
          : format === 'dmy-dot'
            ? `${day}.${month}.${year}`
            : `${day}/${month}/${year}`
  return `${text} ${formatTime(date, locale, format)}`
}
