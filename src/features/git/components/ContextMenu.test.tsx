import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi } from 'vitest'
import { ContextMenu } from './ContextMenu'

it('uses pointer cursors on enabled rows and disabled cursors on every disabled row', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div'),
    renderer = createRoot(host)
  document.body.append(host)
  try {
    await act(async () =>
      renderer.render(
        <ContextMenu
          x={20}
          y={20}
          onClose={() => {}}
          items={[
            { label: 'enabled', onClick: () => {} },
            { label: 'disabled', disabled: true, checked: true, onClick: () => {} },
          ]}
        />,
      ),
    )
    const rows = [...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button')]
    expect(rows[0].classList.contains('cursor-pointer')).toBe(true)
    expect(rows[1].classList.contains('cursor-not-allowed')).toBe(true)
    expect(rows[1].classList.contains('cursor-default')).toBe(false)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})

it('keeps paged menus searchable and keyboard reachable beyond the first page', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div'),
    renderer = createRoot(host),
    pick = vi.fn()
  document.body.append(host)
  try {
    await act(async () =>
      renderer.render(
        <ContextMenu
          x={20}
          y={20}
          maxHeight={300}
          searchLabel="Branches"
          pageSize={100}
          onClose={() => {}}
          items={Array.from({ length: 140 }, (_, at) => ({
            label: `branch-${at}`,
            disabled: at === 100,
            onClick: () => pick(at),
          }))}
        />,
      ),
    )
    const menu = document.querySelector<HTMLElement>('[data-context-menu]')!,
      input = menu.querySelector('input')!
    const key = async (node: Element, key: string) =>
      act(async () => node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
    await key(input, 'ArrowDown')
    expect(document.activeElement?.textContent).toBe('branch-0')
    await key(document.activeElement!, 'End')
    expect(document.activeElement?.textContent).toBe('branch-99')
    await key(document.activeElement!, 'ArrowDown')
    expect(document.activeElement?.textContent).toBe('branch-101')
    await act(async () => (document.activeElement as HTMLButtonElement).click())
    expect(pick).toHaveBeenCalledWith(101)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
