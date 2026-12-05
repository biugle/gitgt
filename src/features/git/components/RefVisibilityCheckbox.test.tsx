import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { RefVisibilityCheckbox } from './RefVisibilityCheckbox'
it('separates pointer double clicks from singles and releases delayed changes on disposal', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div'),
    renderer = createRoot(host),
    changed = vi.fn()
  const paint = (value: 'none' | 'local' | 'all') =>
    act(async () =>
      renderer.render(<RefVisibilityCheckbox value={value} label="Refs" onChange={changed} />),
    )
  try {
    await paint('none')
    const button = () => host.querySelector('button')!
    await act(async () =>
      button().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })),
    )
    expect(button().getAttribute('aria-checked')).toBe('true')
    expect(changed).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(450)
      button().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))
      button().dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
      vi.advanceTimersByTime(1000)
    })
    expect(changed.mock.calls).toEqual([['local']])
    changed.mockClear()
    await paint('local')
    await act(async () => button().click())
    expect(changed.mock.calls).toEqual([['all']])
    changed.mockClear()
    await paint('none')
    await act(async () =>
      button().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })),
    )
    await act(async () => renderer.unmount())
    vi.advanceTimersByTime(1000)
    expect(changed).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
