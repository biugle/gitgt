import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { installTooltips } from '../../../shared/tooltip'
import { ContextMenu } from './ContextMenu'

it('keeps the next menu item visible and only repeats clipped preview text', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  const renderer = createRoot(document.createElement('div'))
  const controller = new AbortController()
  installTooltips(controller.signal)
  try {
    await act(async () =>
      renderer.render(
        <ContextMenu
          x={20}
          y={20}
          focusFirstOnOpen
          tooltipOnOverflowOnly
          onClose={() => {}}
          items={['First', 'Second'].map((label) => ({
            label,
            description: 'Author and date',
            onClick: () => {},
          }))}
        />,
      ),
    )
    const first = document.querySelector<HTMLButtonElement>('[data-menu-index]')!
    const tooltip = () => document.querySelector('[role="tooltip"]')?.textContent
    vi.advanceTimersByTime(500)
    expect(tooltip()).toBeUndefined()
    for (const child of first.querySelectorAll<HTMLElement>('.truncate,.git-label-two')) {
      const hover = () => {
        child.dispatchEvent(new Event('pointerover', { bubbles: true }))
        vi.advanceTimersByTime(500)
      }
      hover()
      expect(tooltip()).toBeUndefined()
      child.style.textOverflow = 'ellipsis'
      Object.defineProperties(child, { scrollWidth: { value: 100 }, clientWidth: { value: 40 } })
      hover()
      expect(tooltip()).toBe(child.textContent)
      child.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }))
    }
  } finally {
    controller.abort()
    await act(async () => renderer.unmount())
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it.each([240, 320, 440])(
  'keeps the count preview beside a %i px menu on a small screen',
  async (width) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('innerWidth', 720)
    vi.useFakeTimers()
    const renderer = createRoot(document.createElement('div'))
    try {
      await act(async () =>
        renderer.render(
          <ContextMenu
            x={8}
            y={20}
            onClose={() => {}}
            focusFirstOnOpen
            items={[
              { label: 'Changes', preview: { badge: '4', content: 'Paths' }, onClick: () => {} },
            ]}
          />,
        ),
      )
      const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
      const bounds = new DOMRect(8, 20, width, 100)
      vi.spyOn(menu, 'getBoundingClientRect').mockReturnValue(bounds)
      await act(async () => vi.advanceTimersByTimeAsync(400))
      const preview = menu.querySelector<HTMLElement>('[data-menu-preview]')!
      const left = parseFloat(preview.style.left)
      expect(left).toBeGreaterThan(bounds.right)
      expect(left + parseFloat(preview.style.maxWidth)).toBeLessThan(window.innerWidth)
      const button = menu.querySelector('button')!
      await act(async () => button.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })))
      await act(async () => preview.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
      await act(async () => vi.advanceTimersByTimeAsync(300))
      expect(preview.isConnected).toBe(true)
      await act(async () => preview.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })))
      await act(async () => vi.advanceTimersByTimeAsync(300))
      expect(preview.isConnected).toBe(false)
    } finally {
      await act(async () => renderer.unmount())
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  },
)

it('keeps keyboard focus rings inside scrollable menu rows', () => {
  const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8')
  expect(styles).toMatch(
    /\[data-context-menu\]\s+\[data-menu-index\]:focus-visible\s*\{\s*outline-offset:\s*-2px;\s*\}/,
  )
})

it('reveals the entire focused row at either edge of a scrollable menu', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const renderer = createRoot(host)
  document.body.append(host)
  try {
    await act(async () =>
      renderer.render(
        <ContextMenu
          x={20}
          y={20}
          maxHeight={60}
          focusFirstOnOpen
          onClose={() => {}}
          items={[
            { label: 'First', description: 'A multiline option', onClick: () => {} },
            { type: 'separator' },
            { label: 'Last', onClick: () => {} },
          ]}
        />,
      ),
    )
    const [first, last] = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')]
    const viewport = first.parentElement!.parentElement!.parentElement!
    const height = 50
    Object.defineProperty(viewport, 'offsetHeight', { value: height })
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 200, height))
    vi.spyOn(first, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(10, 20 - viewport.scrollTop, 200, 36),
    )
    vi.spyOn(last, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(10, 65 - viewport.scrollTop, 200, 28),
    )
    for (const [key, focused, top] of [
      ['End', last, 23],
      ['Home', first, 0],
    ] as const) {
      await act(async () =>
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
      )
      expect(document.activeElement).toBe(focused)
      expect(viewport.scrollTop).toBe(top)
    }
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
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

it('keeps header controls out of the list and enters the first enabled row on ArrowDown', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const renderer = createRoot(document.createElement('div'))
  const close = vi.fn()
  try {
    await act(async () =>
      renderer.render(
        <ContextMenu
          x={20}
          y={20}
          onClose={close}
          heading="History"
          headerActions={<button>Next page</button>}
          maxHeight={90}
          items={[
            { label: 'Unavailable', disabled: true, onClick: () => {} },
            { label: 'Commit', onClick: () => {} },
          ]}
        />,
      ),
    )
    const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
    const action = menu.querySelector('button')!
    expect(action.textContent).toBe('Next page')
    expect(action.closest('.overflow-y-auto')).toBeNull()
    await act(async () => {
      action.focus()
      action.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(document.activeElement?.textContent).toBe('Commit')
    expect(close).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
    vi.unstubAllGlobals()
  }
})

it('keeps a history menu open during detail-pane scrolling and closes on history scrolling', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div'),
    history = document.createElement('div'),
    detail = document.createElement('div')
  document.body.append(host, history, detail)
  const renderer = createRoot(host),
    close = vi.fn()
  try {
    await act(async () =>
      renderer.render(
        <ContextMenu
          x={20}
          y={20}
          scrollBoundary={history}
          onClose={close}
          items={[{ label: 'action', onClick: () => {} }]}
        />,
      ),
    )
    await act(async () => detail.dispatchEvent(new Event('scroll')))
    expect(close).not.toHaveBeenCalled()
    expect(document.querySelector('[role="menu"]')).not.toBeNull()
    await act(async () => history.dispatchEvent(new Event('scroll')))
    expect(close).toHaveBeenCalledOnce()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    history.remove()
    detail.remove()
    vi.unstubAllGlobals()
  }
})

it.each(['detail', 'history', 'ancestor', 'menu', 'escape', 'outside', 'resize', 'default'])(
  'preserves context-menu dismissal and disposal for %s events',
  async (source) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const host = document.createElement('div'),
      outer = document.createElement('div'),
      history = document.createElement('div'),
      detail = document.createElement('div'),
      close = vi.fn()
    outer.append(history, detail)
    document.body.append(host, outer)
    const renderer = createRoot(host)
    let mounted = true
    try {
      await act(async () =>
        renderer.render(
          <ContextMenu
            x={20}
            y={20}
            scrollBoundary={source === 'default' ? undefined : history}
            onClose={close}
            items={[{ label: 'action', onClick: () => {} }]}
          />,
        ),
      )
      const dispatch = () => {
        if (source === 'escape')
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        else if (source === 'outside')
          detail.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
        else if (source === 'resize') window.dispatchEvent(new Event('resize'))
        else
          (source === 'history'
            ? history
            : source === 'ancestor'
              ? outer
              : source === 'menu'
                ? document.querySelector('[data-context-menu]')!
                : detail
          ).dispatchEvent(new Event('scroll'))
      }
      await act(async () => {
        await Promise.resolve()
        dispatch()
      })
      expect(close).toHaveBeenCalledTimes(['detail', 'menu'].includes(source) ? 0 : 1)
      await act(async () => renderer.unmount())
      mounted = false
      close.mockClear()
      // A removed menu must release every global dismissal listener.
      await act(async () => {
        history.dispatchEvent(new Event('scroll'))
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        detail.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
        window.dispatchEvent(new Event('resize'))
      })
      expect(close).not.toHaveBeenCalled()
    } finally {
      if (mounted) await act(async () => renderer.unmount())
      host.remove()
      outer.remove()
      vi.unstubAllGlobals()
    }
  },
)
