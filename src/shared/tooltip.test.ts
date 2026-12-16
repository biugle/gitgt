import { afterEach, expect, it, vi } from 'vitest'
import { installTooltips } from './tooltip'
let controller: AbortController
const boot = () => {
  controller = new AbortController()
  installTooltips(controller.signal)
  vi.useFakeTimers()
}
afterEach(() => {
  window.getSelection()?.removeAllRanges()
  controller?.abort()
  vi.useRealTimers()
  document.body.replaceChildren()
})

it('keeps reference overflow hover content selectable, scrollable and bounded until dismissal', () => {
  document.body.innerHTML = '<button data-tip-interactive="true">+200</button>'
  const button = document.querySelector('button')!
  button.dataset.tip = Array.from({ length: 200 }, (_, i) => `origin/feature-${i}`).join('\n')
  boot()
  button.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  const bubble = document.querySelector<HTMLElement>('[role="tooltip"]')!
  expect(bubble.dataset.interactive).toBe('true')
  expect(parseFloat(bubble.style.maxHeight)).toBeLessThanOrEqual(window.innerHeight - 16)
  button.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: bubble }))
  bubble.dispatchEvent(new Event('pointerover', { bubbles: true }))
  bubble.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  bubble.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(400)
  expect(document.querySelector('[role="tooltip"]')).toBe(bubble)
  const range = document.createRange()
  range.selectNodeContents(bubble)
  window.getSelection()!.addRange(range)
  bubble.dispatchEvent(
    new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
  )
  document.body.dispatchEvent(new Event('pointerover', { bubbles: true }))
  bubble.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true }))
  vi.advanceTimersByTime(400)
  expect(window.getSelection()!.toString()).toBe(button.dataset.tip)
  expect(document.querySelector('[role="tooltip"]')).toBe(bubble)
  bubble.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  expect(button.hasAttribute('aria-describedby')).toBe(false)
  button.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  controller.abort()
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  expect(vi.getTimerCount()).toBe(0)
})
it('renders omitted cleanup names in a fixed, scrollable tooltip', () => {
  document.body.innerHTML =
    '<span tabindex="0" data-tip-interactive="true" data-tip-omitted="true">+ 101</span>'
  const target = document.querySelector<HTMLElement>('span')!
  target.dataset.tip = Array.from({ length: 101 }, (_, index) => `tag-${index}`).join('\n')
  boot()
  target.dispatchEvent(new Event('focusin', { bubbles: true }))
  vi.advanceTimersByTime(400)
  const bubble = document.querySelector<HTMLElement>('[role="tooltip"]')!
  expect(bubble.dataset.interactive).toBe('true')
  expect(bubble.dataset.omitted).toBe('true')
  expect(bubble.textContent?.split('\n')).toHaveLength(101)
  expect(bubble.tabIndex).toBe(0)
  controller.abort()
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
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

it('highlights the leading timestamp in a multiline shared tooltip', () => {
  document.body.innerHTML = '<button>Blame</button>'
  const button = document.querySelector<HTMLButtonElement>('button')!
  button.dataset.tipLeading = 'Dec 15, 2026 09:30'
  button.dataset.tip = ['Dec 15, 2026 09:30', 'abc123', 'Author', 'Subject'].join('\n')
  boot()
  button.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  const tooltip = document.querySelector<HTMLElement>('[role="tooltip"]')!
  expect(tooltip.querySelector('.hover-tooltip-leading')?.textContent).toBe('Dec 15, 2026 09:30')
  expect(tooltip.textContent).toBe('Dec 15, 2026 09:30\nabc123\nAuthor\nSubject')
  controller.abort()
})

it('renders group project names as emphasized text with secondary paths', () => {
  document.body.innerHTML = '<button data-tip-interactive="true">3</button>'
  const button = document.querySelector<HTMLButtonElement>('button')!
  button.dataset.tip = 'Project <one> · /projects/one\nProject two · /projects/two'
  button.dataset.tipProjects = JSON.stringify({
    projects: [
      { name: 'Project <one>', path: '/projects/one' },
      { name: 'Project two', path: '/projects/two' },
    ],
    more: 1,
  })
  boot()
  button.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  const tooltip = document.querySelector<HTMLElement>('[role="tooltip"]')!
  expect(tooltip.dataset.projectList).toBe('true')
  expect([...tooltip.querySelectorAll('strong')].map((name) => name.textContent)).toEqual([
    'Project <one>',
    'Project two',
  ])
  expect(
    [...tooltip.querySelectorAll('.hover-tooltip-project span')].map((path) => path.textContent),
  ).toEqual(['/projects/one', '/projects/two'])
  expect(tooltip.querySelector('img')).toBeNull()
  expect(tooltip.querySelector('.hover-tooltip-more')?.textContent).toBe('… 1 more')
  controller.abort()
})
