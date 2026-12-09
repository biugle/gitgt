import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { RefVisibilityCheckbox } from './RefVisibilityCheckbox'

const gitCss = readFileSync(resolve(process.cwd(), 'src/features/git/git.css'), 'utf8')

it('renders a full-size bold history mark with the theme contrast foreground', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div'),
    renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(<RefVisibilityCheckbox value="all" label="Refs" onChange={vi.fn()} />),
    )
    const mark = host.querySelector<SVGSVGElement>('.git-ref-checkbox svg')
    expect(mark?.getAttribute('width')).toBe('14')
    expect(mark?.getAttribute('height')).toBe('14')
    expect(mark?.getAttribute('stroke-width')).toBe('3.5')
    expect(gitCss).toMatch(/\.git-ref-checkbox-checked\s*\{[^}]*color:\s*var\(--c-accent-fg\)/)
  } finally {
    await act(async () => renderer.unmount())
    vi.unstubAllGlobals()
  }
})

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
