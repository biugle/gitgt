import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { VirtualList, virtualRange } from './VirtualList'
afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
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
