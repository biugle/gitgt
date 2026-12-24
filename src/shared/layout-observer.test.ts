import { expect, it, vi } from 'vitest'
import { createLayoutObserver } from './layout-observer'

it('coalesces resize bursts by target and drops pending updates on disposal', () => {
  vi.useFakeTimers()
  let deliver!: (entries: ResizeObserverEntry[]) => void
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: typeof deliver) {
        deliver = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  const update = vi.fn()
  const observer = createLayoutObserver(update)
  const entry = (target: Element, width: number) =>
    ({ target, contentRect: new DOMRect(0, 0, width, 10) }) as ResizeObserverEntry
  const first = entry(document.body, 20)
  const latest = entry(document.body, 40)
  const other = entry(document.documentElement, 10)
  try {
    deliver([first, other])
    deliver([latest])
    expect(update).not.toHaveBeenCalled()
    vi.advanceTimersToNextFrame()
    expect(update).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledWith([latest, other])
    deliver([first])
    observer.disconnect()
    vi.advanceTimersToNextFrame()
    expect(update).toHaveBeenCalledOnce()
  } finally {
    observer.disconnect()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
