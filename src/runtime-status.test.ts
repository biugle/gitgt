import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installRuntimeStatus } from './runtime-status'
import { notify, currentNotice } from './shared/notice'
const visibility = vi.hoisted(() => ({ change: (_visible: boolean) => {}, stop: vi.fn() }))
vi.mock('./lib/application-visibility', () => ({
  onApplicationVisibility: async (change: (visible: boolean) => void) => {
    visibility.change = change
    return visibility.stop
  },
}))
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

it('refreshes the memory readout on double-click and exposes an equivalent keyboard action', async () => {
  vi.useFakeTimers()
  memory
    .mockResolvedValueOnce(1048576)
    .mockResolvedValueOnce(2097152)
    .mockResolvedValueOnce(3145728)
  const root = document.createElement('div'),
    controller = new AbortController()
  root.innerHTML = '<span data-memory></span>'
  document.body.append(root)
  installRuntimeStatus(controller.signal, root)
  const readout = root.querySelector<HTMLElement>('[data-memory]')!

  await vi.advanceTimersByTimeAsync(0)
  expect(readout.textContent).toBe('1.0 MB')
  expect(readout.getAttribute('role')).toBe('button')
  expect(readout.tabIndex).toBe(0)
  expect(readout.getAttribute('aria-label')).toContain('Double-click')
  expect(readout.title).toContain('Native process RSS')

  readout.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  await vi.advanceTimersByTimeAsync(0)
  expect(memory).toHaveBeenCalledTimes(2)
  expect(readout.textContent).toBe('2.0 MB')

  const keyboard = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
  readout.dispatchEvent(keyboard)
  await vi.advanceTimersByTimeAsync(0)
  expect(keyboard.defaultPrevented).toBe(true)
  expect(memory).toHaveBeenCalledTimes(3)
  expect(readout.textContent).toBe('3.0 MB')

  controller.abort()
  expect(readout.hasAttribute('role')).toBe(false)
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

it('renders escaped notices only in the title and expires all kinds except explicit loading', async () => {
  vi.useFakeTimers()
  const root = document.createElement('div'),
    controller = new AbortController()
  root.innerHTML = '<span class="operation-title"></span>'
  document.body.append(root)
  installRuntimeStatus(controller.signal, root)
  for (const kind of ['success', 'warning', 'error', 'info', 'default'] as const) {
    notify('<script>test</script>', kind)
    const title = root.querySelector<HTMLElement>('.operation-title')!
    expect(title.textContent).toBe('<script>test</script>')
    expect(title.dataset.noticeKind).toBe(kind)
    expect(root.querySelector('script')).toBeNull()
    expect(document.querySelector('.operation-toast')).toBeNull()
    await vi.advanceTimersByTimeAsync(4000)
    expect(title.textContent).toBe('')
  }
  const cancel = notify('Working', 'loading')
  await vi.advanceTimersByTimeAsync(10000)
  expect(currentNotice()?.message).toBe('Working')
  expect(root.querySelector('.operation-loading-text')?.textContent).toBe('Working')
  expect(root.hasAttribute('data-operation-loading')).toBe(true)
  cancel()
  expect(root.querySelector('.operation-title')?.textContent).toBe('')
  expect(root.hasAttribute('data-operation-loading')).toBe(false)
  controller.abort()
  expect(vi.getTimerCount()).toBe(0)
})

it('keeps long top-bar status messages truncated while exposing their full text on hover', () => {
  vi.useFakeTimers()
  const root = document.createElement('div'),
    controller = new AbortController()
  root.innerHTML = '<span class="operation-title"></span>'
  document.body.append(root)
  installRuntimeStatus(controller.signal, root)
  const message = '正在扫描目录 ' + '/projects/'.repeat(80)
  notify(message, 'loading')
  const title = root.querySelector<HTMLElement>('.operation-title')!
  expect(title.textContent).toBe(message)
  expect(title.title).toBe(message)
  controller.abort()
  expect(vi.getTimerCount()).toBe(0)
})

it('stops work and pauses motion during native hide even if WebView focus is unchanged', async () => {
  vi.useFakeTimers()
  const root = document.createElement('div')
  const controller = new AbortController()
  installRuntimeStatus(controller.signal, root)
  await vi.advanceTimersByTimeAsync(0)
  visibility.change(false)
  root.dispatchEvent(new Event('pointerdown'))
  expect(root.dataset.runtimeVisible).toBe('false')
  await vi.advanceTimersByTimeAsync(60000)
  expect(memory).toHaveBeenCalledTimes(1)
  visibility.change(true)
  expect(root.dataset.runtimeVisible).toBe('true')
  expect(memory).toHaveBeenCalledTimes(2)
  controller.abort()
  expect(visibility.stop).toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})
