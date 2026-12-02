import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installRuntimeStatus } from './runtime-status'
const memory = vi.hoisted(() => vi.fn().mockResolvedValue(1048576))
vi.mock('./lib/api', () => ({ native: true, api: { memoryUsage: memory } }))
beforeEach(() => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  memory.mockClear()
})
afterEach(() => {
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
it('retains native editing context menus and suppresses the generic WebView menu', () => {
  vi.useFakeTimers()
  const controller = new AbortController(),
    root = document.createElement('div')
  root.innerHTML =
    '<input><textarea></textarea><div contenteditable="true"><span>editable</span></div><button>Action</button>'
  document.body.append(root)
  installRuntimeStatus(controller.signal, root)
  for (const selector of ['input', 'textarea', '[contenteditable] span', 'button']) {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    root.querySelector(selector)!.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(selector === 'button')
  }
  controller.abort()
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  root.querySelector('button')!.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
})

it('pauses the existing memory lifecycle while hidden and releases it on disposal', () => {
  vi.useFakeTimers()
  const descriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState')
  const root = document.createElement('div'),
    controller = new AbortController()
  try {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    installRuntimeStatus(controller.signal, root)
    expect(root.dataset.runtimeVisible).toBe('true')
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(root.dataset.runtimeVisible).toBe('false')
    expect(vi.getTimerCount()).toBe(0)
    controller.abort()
    expect(root.dataset.runtimeVisible).toBeUndefined()
  } finally {
    controller.abort()
    if (descriptor) Object.defineProperty(document, 'visibilityState', descriptor)
    else Reflect.deleteProperty(document, 'visibilityState')
  }
})

it('reads every 30 seconds only in foreground and resumes on interaction without overlapping reads', async () => {
  vi.useFakeTimers()
  const focus = vi.mocked(document.hasFocus)
  const root = document.createElement('div'),
    controller = new AbortController()
  document.body.append(root)
  installRuntimeStatus(controller.signal, root)
  await vi.advanceTimersByTimeAsync(0)
  expect(memory).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(30000)
  expect(memory).toHaveBeenCalledTimes(2)
  focus.mockReturnValue(false)
  window.dispatchEvent(new Event('blur'))
  await vi.advanceTimersByTimeAsync(120000)
  expect(memory).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
  focus.mockReturnValue(true)
  root.dispatchEvent(new Event('pointerdown'))
  await vi.advanceTimersByTimeAsync(0)
  expect(memory).toHaveBeenCalledTimes(3)
  controller.abort()
  expect(vi.getTimerCount()).toBe(0)
})

it('never overlaps a pending sample or re-arms it after backgrounding', async () => {
  vi.useFakeTimers()
  let finish!: (bytes: number) => void
  memory.mockImplementationOnce(
    () =>
      new Promise<number>((resolve) => {
        finish = resolve
      }),
  )
  const root = document.createElement('div'),
    controller = new AbortController()
  installRuntimeStatus(controller.signal, root)
  root.dispatchEvent(new Event('pointerdown'))
  root.dispatchEvent(new KeyboardEvent('keydown'))
  expect(memory).toHaveBeenCalledTimes(1)
  vi.mocked(document.hasFocus).mockReturnValue(false)
  window.dispatchEvent(new Event('blur'))
  finish(1048576)
  await vi.advanceTimersByTimeAsync(0)
  expect(vi.getTimerCount()).toBe(0)
  controller.abort()
})
