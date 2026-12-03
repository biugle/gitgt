import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { VirtualList, virtualRange } from './VirtualList'
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})
it('uses the outer scroll viewport without an inner scrollbar and preserves virtual keyboard navigation', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const host = document.createElement('div')
  document.body.append(host)
  Object.defineProperty(host, 'clientHeight', { value: 280 })
  const scrollParent = { current: host }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const top = this === host ? 0 : 56 - host.scrollTop
    return {
      top,
      bottom: top + 280,
      height: 280,
      left: 0,
      right: 200,
      width: 200,
      x: 0,
      y: top,
      toJSON() {},
    }
  })
  const root = createRoot(host)
  try {
    await act(async () =>
      root.render(
        <VirtualList count={5000} rowHeight={28} scrollParent={scrollParent}>
          {(index) => <button>{`item-${index}`}</button>}
        </VirtualList>,
      ),
    )
    expect(host.querySelector('[role="list"]')?.className).not.toContain('overflow-auto')
    expect(host.querySelectorAll('button').length).toBeLessThan(25)
    await act(async () =>
      host
        .querySelector('button')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })),
    )
    expect(host.scrollTop).toBeGreaterThan(100000)
    expect(document.activeElement?.textContent).toBe('item-4999')
    expect(host.querySelectorAll('button').length).toBeLessThan(25)
  } finally {
    await act(async () => root.unmount())
  }
})
it('keeps five thousand rows to a viewport and lets keyboard navigation reach the last row', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <VirtualList count={5000} rowHeight={28} maxHeight={280}>
        {(index) => <button>{`branch-${index}`}</button>}
      </VirtualList>,
    ),
  )
  expect(host.querySelectorAll('button').length).toBeLessThan(25)
  const first = host.querySelector('button')!
  await act(async () =>
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })),
  )
  expect(host.textContent).toContain('branch-4999')
  expect(document.activeElement?.textContent).toBe('branch-4999')
  expect(host.querySelectorAll('button').length).toBeLessThan(25)
  await act(async () =>
    root.render(
      <VirtualList count={3} rowHeight={28} maxHeight={280}>
        {(index) => <button>{`branch-${index}`}</button>}
      </VirtualList>,
    ),
  )
  expect(host.querySelectorAll('button').length).toBe(3)
  await act(async () => root.unmount())
})
it('clamps a stale scroll position after a large list shrinks', () => {
  expect(virtualRange(3, 100000, 280, 28)).toEqual({ start: 0, end: 3 })
  const range = virtualRange(5000, 80000, 280, 28)
  expect(range.end - range.start).toBeLessThanOrEqual(20)
})
