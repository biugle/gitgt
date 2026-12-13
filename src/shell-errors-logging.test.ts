import { expect, it, vi } from 'vitest'

const append = vi.fn().mockResolvedValue(undefined)
const ensure = vi.fn().mockResolvedValue('/logs/error.log')

vi.mock('./lib/api', () => ({ native: true }))
vi.mock('./lib/error-log-api', () => ({
  appendErrorLog: append,
  ensureErrorLog: ensure,
}))

const { installErrorReporting } = await import('./shell-errors')

it('creates the log on install and writes every captured failure with its fields', () => {
  document.body.innerHTML = ''
  append.mockClear()
  ensure.mockClear()
  installErrorReporting()
  expect(ensure).toHaveBeenCalledOnce()

  window.dispatchEvent(new ErrorEvent('error', { error: new Error('white screen') }))
  expect(append).toHaveBeenCalledTimes(1)
  const entry = append.mock.calls[0][0]
  expect(entry.kind).toBe('window')
  expect(entry.reason).toBe('white screen')
  expect(entry.content).toContain('white screen')
  expect(new Date(entry.time).toString()).not.toBe('Invalid Date')

  window.dispatchEvent(new ErrorEvent('error', { error: new Error('second') }))
  expect(append).toHaveBeenCalledTimes(2)

  document.body.innerHTML = ''
})
