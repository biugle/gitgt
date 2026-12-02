import { afterEach, expect, it, vi } from 'vitest'
import { installTooltips } from './tooltip'
let controller: AbortController
const boot = () => {
  controller = new AbortController()
  installTooltips(controller.signal)
  vi.useFakeTimers()
}
afterEach(() => {
  controller?.abort()
  vi.useRealTimers()
  document.body.replaceChildren()
})
it('shows a disabled icon tooltip inside its modal, restores titles and releases on dismissal', () => {
  document.body.innerHTML =
    '<dialog open><button disabled aria-label="Remove" title="Close the worktree first"><svg></svg></button></dialog>'
  boot()
  const button = document.querySelector('button')!
  button.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  expect(document.querySelector('dialog [role="tooltip"]')?.textContent).toBe(
    'Close the worktree first',
  )
  expect(button.getAttribute('aria-describedby')).toBe('gitgt-hover-tooltip')
  document.dispatchEvent(new Event('scroll'))
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  expect(button.title).toBe('Close the worktree first')
  expect(button.hasAttribute('aria-describedby')).toBe(false)
})
it('provides the full ellipsized text on hover without scanning the page', () => {
  document.body.innerHTML =
    '<span style="text-overflow:ellipsis">A very long repository name</span>'
  boot()
  const span = document.querySelector('span')!
  Object.defineProperties(span, { scrollWidth: { value: 200 }, clientWidth: { value: 40 } })
  span.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(span.textContent)
  controller.abort()
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
})
