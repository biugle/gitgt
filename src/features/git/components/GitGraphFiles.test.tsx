import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { GitGraphFiles } from './GitGraphFiles'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('reveals a restored selection in sorted rows only on request and permits manual scrolling', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(120)
  const host = document.createElement('div')
  const renderer = createRoot(host)
  const files = Array.from({ length: 100 }, (_, index) => ({
    path: `file-${99 - index}.ts`,
    status: 'M',
  }))
  const select = vi.fn()
  const render = (selected: string, revealSelected?: boolean, items = files) =>
    act(async () =>
      renderer.render(
        <GitGraphFiles
          files={items}
          tree={false}
          selected={selected}
          onSelect={select}
          revealSelected={revealSelected}
        />,
      ),
    )
  try {
    await render('file-80.ts')
    const list = host.querySelector<HTMLElement>('[role="list"]')!
    const selectedRow = () => list.querySelector<HTMLElement>('[aria-selected="true"]')?.title
    expect(list.scrollTop).toBe(0)
    expect(selectedRow()).toBeUndefined()
    await render('file-80.ts', true)
    expect(selectedRow()).toBe('file-80.ts')
    expect(list.scrollTop).toBe(81 * 24 - list.clientHeight)
    await render('file-78.ts', true)
    expect(list.scrollTop).toBe(81 * 24 - list.clientHeight)
    await act(async () => {
      list.scrollTop = 0
      list.dispatchEvent(new Event('scroll'))
    })
    await render('file-78.ts', true, [...files])
    expect(list.scrollTop).toBe(0)
    expect(selectedRow()).toBeUndefined()
    await render('file-78.ts', true, files.slice(0, 50))
    expect(selectedRow()).toBe('file-78.ts')
    await render('file-51.ts', true, files.slice(0, 50))
    expect(selectedRow()).toBe('file-51.ts')
    expect(list.scrollTop).toBe(24)
    expect(select).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
  }
})
