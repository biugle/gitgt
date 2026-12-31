import { expect, it, vi } from 'vitest'
import {
  nativeWindowIsActive,
  observeWindowForeground,
  onApplicationVisibility,
} from './application-visibility'

const bridge = vi.hoisted(() => ({
  callback: undefined as ((event: { payload: boolean }) => void) | undefined,
  stop: vi.fn(),
  target: '',
  window: { label: 'repo-test', isVisible: vi.fn(), isMinimized: vi.fn(), isFocused: vi.fn() },
}))
vi.mock('./api', () => ({ native: true }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => bridge.window }))
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (
    _name: string,
    callback: (event: { payload: boolean }) => void,
    options?: { target: string },
  ) => {
    bridge.callback = callback
    bridge.target = options?.target ?? ''
    return bridge.stop
  },
}))

it('releases a native event once and ignores queued callbacks when its window is gone', async () => {
  bridge.stop.mockReset().mockRejectedValueOnce(new Error('window disappeared'))
  const change = vi.fn()
  const stop = await onApplicationVisibility(change)
  expect(bridge.target).toBe('repo-test')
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
  const previous = bridge.callback
  const stop = observeWindowForeground((active) => transitions.push(active))
  await vi.waitFor(() => expect(bridge.callback).not.toBe(previous))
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

it('only confirms the current foreground window and fails closed if its native state disappears', async () => {
  for (const visible of [false, true])
    for (const minimized of [false, true])
      for (const focused of [false, true]) {
        bridge.window.isVisible.mockResolvedValue(visible)
        bridge.window.isMinimized.mockResolvedValue(minimized)
        bridge.window.isFocused.mockResolvedValue(focused)
        expect(await nativeWindowIsActive()).toBe(visible && !minimized && focused)
      }
  bridge.window.isFocused.mockRejectedValueOnce(new Error('window gone'))
  expect(await nativeWindowIsActive()).toBe(false)
})
