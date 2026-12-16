import { beforeEach, expect, it, vi } from 'vitest'
import { nativeCall } from './api'
import {
  appendErrorLog,
  ensureErrorLog,
  recordCapturedError,
  revealErrorLog,
} from './error-log-api'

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

it('redacts credentials for every error source before writing', async () => {
  vi.mocked(nativeCall).mockResolvedValue(undefined)
  const { recordErrorLog } = await import('./error-log-api')
  recordErrorLog({
    time: '2026-12-13T02:00:00.000Z',
    kind: 'window',
    reason: 'request failed token=secret-value',
    content: 'https://user:password@example.test/repo',
  })
  await vi.waitFor(() =>
    expect(nativeCall).toHaveBeenCalledWith('append_error_log', expect.anything()),
  )
  const entry = vi.mocked(nativeCall).mock.calls.at(-1)?.[1]?.entry as {
    reason: string
    content: string
  }
  expect(entry.reason).not.toContain('secret-value')
  expect(entry.content).not.toContain('user:password')
})

it('reveals the log through the native command', async () => {
  vi.mocked(nativeCall).mockResolvedValue(undefined)
  await revealErrorLog()
  expect(nativeCall).toHaveBeenCalledWith('reveal_error_log')
})

it('records an operation failure with its original message and redacts credential values', async () => {
  vi.mocked(nativeCall).mockResolvedValue(undefined)
  recordCapturedError(new Error('push failed token=secret-value'), 'workspace-operation')
  await vi.waitFor(() =>
    expect(nativeCall).toHaveBeenCalledWith('append_error_log', expect.anything()),
  )
  const entry = vi.mocked(nativeCall).mock.calls.at(-1)?.[1]?.entry as {
    reason: string
    content: string
  }
  expect(entry.reason).toContain('push failed')
  expect(entry.reason).not.toContain('secret-value')
  expect(entry.content).not.toContain('secret-value')
})

it('does not put warning-level recoverable fallbacks in the error log', () => {
  vi.mocked(nativeCall).mockResolvedValue(undefined)
  recordCapturedError(
    new Error('native menu unavailable'),
    'native-menu-sync',
    'Warning',
    'warning',
  )
  expect(nativeCall).not.toHaveBeenCalled()
})
