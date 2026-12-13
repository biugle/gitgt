import { beforeEach, expect, it, vi } from 'vitest'
import { nativeCall } from './api'
import { appendErrorLog, ensureErrorLog, revealErrorLog } from './error-log-api'

vi.mock('./api', () => ({ nativeCall: vi.fn() }))

beforeEach(() => vi.mocked(nativeCall).mockReset())

it('creates the log file through the native command', async () => {
  vi.mocked(nativeCall).mockResolvedValue('/logs/error.log')
  expect(await ensureErrorLog()).toBe('/logs/error.log')
  expect(nativeCall).toHaveBeenCalledWith('ensure_error_log')
})

it('appends time, type, reason and content as data', async () => {
  vi.mocked(nativeCall).mockResolvedValue(undefined)
  await appendErrorLog({
    time: '2026-12-13T02:00:00.000Z',
    kind: 'graph',
    reason: 'boom',
    content: 'stack',
  })
  expect(nativeCall).toHaveBeenCalledWith('append_error_log', {
    entry: {
      time: '2026-12-13T02:00:00.000Z',
      kind: 'graph',
      reason: 'boom',
      content: 'stack',
    },
  })
})

it('reveals the log through the native command', async () => {
  vi.mocked(nativeCall).mockResolvedValue(undefined)
  await revealErrorLog()
  expect(nativeCall).toHaveBeenCalledWith('reveal_error_log')
})
