import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ContextMenu } from './ContextMenu'

it('keeps keyboard focus rings inside scrollable menu rows', () => {
  const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8')
  expect(styles).toMatch(
    /\[data-context-menu\]\s+\[data-menu-index\]:focus-visible\s*\{\s*outline-offset:\s*-1px;\s*\}/,
  )
})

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

it('renders semantic action tones while preserving destructive red styling', async () => {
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
            { label: 'Merge', tone: 'accent', onClick: () => {} },
            { label: 'Cherry-pick', tone: 'success', onClick: () => {} },
            { label: 'Edit message', tone: 'warning', onClick: () => {} },
            { label: 'Delete', danger: true, onClick: () => {} },
          ]}
        />,
      ),
    )
    const rows = [...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button')]
    expect(rows.map((row) => row.dataset.menuTone)).toEqual([
      'accent',
      'success',
      'warning',
      'danger',
    ])
    expect(
      rows.map((row) => row.className.match(/text-(?:accent|success|warning|danger)/)?.[0]),
    ).toEqual(['text-accent', 'text-success', 'text-warning', 'text-danger'])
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
