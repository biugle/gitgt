import { expect, it, vi } from 'vitest'
import { observeWindowForeground, onApplicationVisibility } from './application-visibility'

const bridge = vi.hoisted(() => ({
  callback: undefined as ((event: { payload: boolean }) => void) | undefined,
  stop: vi.fn(),
}))
vi.mock('./api', () => ({ native: true }))
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (_name: string, callback: (event: { payload: boolean }) => void) => {
    bridge.callback = callback
    return bridge.stop
  },
}))

it('releases a native event once and ignores queued callbacks when its window is gone', async () => {
  bridge.stop.mockReset().mockRejectedValueOnce(new Error('window disappeared'))
  const change = vi.fn()
  const stop = await onApplicationVisibility(change)
  stop()
  stop()
  bridge.callback?.({ payload: true })
  expect(bridge.stop).toHaveBeenCalledOnce()
  expect(change).not.toHaveBeenCalled()
})

it('suspends on native hide even if WebView focus and visibility remain unchanged', async () => {
  bridge.stop.mockReset()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const transitions: boolean[] = []
  const stop = observeWindowForeground((active) => transitions.push(active))
  await Promise.resolve()
  bridge.callback?.({ payload: false })
  expect(transitions).toEqual([true, false])
  window.dispatchEvent(new Event('focus'))
  expect(transitions).toEqual([true, false])
  bridge.callback?.({ payload: true })
  window.dispatchEvent(new Event('blur'))
  expect(transitions).toEqual([true, false, true, false])
  stop()
  await Promise.resolve()
  expect(bridge.stop).toHaveBeenCalledOnce()
  window.dispatchEvent(new Event('focus'))
  expect(transitions).toEqual([true, false, true, false])
  vi.restoreAllMocks()
})
