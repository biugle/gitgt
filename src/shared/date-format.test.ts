import { afterEach, expect, it } from 'vitest'
import { formatTimestamp, formatTime } from './date-format'
afterEach(() => {
  delete document.documentElement.dataset.dateFormat
})
const date = new Date(2026, 11, 3, 13, 4, 5)
it('uses the full default timestamp before a manual format is applied', () => {
  expect(formatTimestamp(date.getTime(), 'en')).toBe('2026-12-03 13:04:05')
})
it('formats common date orders and clocks consistently in local time', () => {
  expect(formatTimestamp(date.getTime(), 'en', 'iso')).toBe('2026-12-03 13:04:05')
  expect(formatTimestamp(date.getTime(), 'en', 'ymd')).toBe('2026/12/03 13:04:05')
  expect(formatTimestamp(date.getTime(), 'en', 'dmy')).toBe('03/12/2026 13:04:05')
  expect(formatTimestamp(date.getTime(), 'en', 'mdy')).toBe('12/03/2026 01:04:05 PM')
  expect(formatTimestamp(date.getTime(), 'en', 'dmy-dot')).toBe('03.12.2026 13:04:05')
  expect(formatTime(new Date(2026, 11, 3, 0, 1, 2), 'en', 'mdy')).toBe('12:01:02 AM')
})
it('uses the selected format and safely falls back for future formats and invalid dates', () => {
  document.documentElement.dataset.dateFormat = 'iso'
  expect(formatTimestamp(date.getTime(), 'zh-CN')).toBe('2026-12-03 13:04:05')
  expect(formatTimestamp(date.getTime(), 'en', 'future')).toBe(
    formatTimestamp(date.getTime(), 'en', 'system'),
  )
  expect(formatTimestamp(NaN)).toBe('')
})
