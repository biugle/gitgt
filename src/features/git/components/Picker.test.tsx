import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Picker } from './Picker'
it('searches long branch lists and selects the matching complete name', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host),
    picked = vi.fn()
  try {
    await act(async () =>
      root.render(
        <Picker
          label="Branch"
          searchable
          value="branch-0"
          options={Array.from({ length: 250 }, (_, i) => ({
            id: `branch-${i}`,
            label: `branch-${i}`,
          }))}
          onPick={picked}
        />,
      ),
    )
    await act(async () => host.querySelector<HTMLButtonElement>('button')!.click())
    const input = document.querySelector<HTMLInputElement>('[data-context-menu] input')!
    expect(document.activeElement).toBe(input)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'branch-249',
      )
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const match = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ].find((button) => button.textContent?.includes('branch-249'))!
    expect(match).toBeTruthy()
    await act(async () => match.click())
    expect(picked).toHaveBeenCalledWith('branch-249')
    expect(document.querySelector('[data-context-menu]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
