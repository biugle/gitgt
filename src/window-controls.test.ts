import { afterEach, expect, it, vi } from 'vitest'
import { installWindowsChrome } from './window-controls'
const handle = vi.hoisted(() => ({
  isMaximized: vi.fn(async () => false),
  isFullscreen: vi.fn(async () => false),
  onResized: vi.fn(async (_callback: () => void) => vi.fn()),
}))
vi.mock('./lib/api', () => ({ native: true }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => handle }))
afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  document.body.replaceChildren()
})
it('registers one window-state subscription and distinguishes maximize, double-click and F11', async () => {
  vi.useFakeTimers()
  document.documentElement.lang = 'en'
  const root = document.createElement('div'),
    controller = new AbortController(),
    action = vi.fn()
  root.innerHTML = '<button data-window="maximize"></button>'
  document.body.append(root)
  await installWindowsChrome(controller.signal, root, action)
  await installWindowsChrome(controller.signal, root, action)
  expect(handle.onResized).toHaveBeenCalledOnce()
  const button = root.querySelector('button')!
  expect(button.getAttribute('aria-label')).toBe('Maximize / restore')
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))
  button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
  await vi.advanceTimersByTimeAsync(500)
  expect(action.mock.calls).toEqual([['fullscreen']])
  action.mockClear()
  button.click()
  expect(action.mock.calls).toEqual([['maximize']])
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11', bubbles: true }))
  expect(action).toHaveBeenLastCalledWith('fullscreen')
  controller.abort()
  action.mockClear()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11' }))
  expect(action).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})
it('renders Restore in fullscreen and exits fullscreen through the same caption button', async () => {
  document.documentElement.lang = 'en'
  handle.isFullscreen.mockResolvedValueOnce(true)
  const root = document.createElement('div'),
    controller = new AbortController(),
    action = vi.fn()
  root.innerHTML = '<button data-window="maximize"></button>'
  await installWindowsChrome(controller.signal, root, action)
  const button = root.querySelector('button')!
  expect(button.getAttribute('aria-label')).toBe('Restore')
  button.click()
  expect(action).toHaveBeenCalledWith('fullscreen')
  controller.abort()
})
