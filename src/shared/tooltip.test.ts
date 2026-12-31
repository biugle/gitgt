import { afterEach, expect, it, vi } from 'vitest'
import { installTooltips } from './tooltip'
let controller: AbortController
const boot = () => {
  controller = new AbortController()
  installTooltips(controller.signal)
  vi.useFakeTimers()
}
it.each(['listbox', 'menu', 'dialog'])(
  'keeps a %s trigger tooltip out of its own open popup',
  async (kind) => {
    boot()
    const trigger = document.createElement('button')
    trigger.title = 'Selected value'
    trigger.setAttribute('aria-haspopup', kind)
    trigger.setAttribute('aria-expanded', 'false')
    document.body.append(trigger)
    const bubble = () => document.querySelector('[role="tooltip"]')
    for (const event of ['focusin', 'pointerover']) {
      trigger.dispatchEvent(new Event(event, { bubbles: true }))
      vi.advanceTimersByTime(400)
      expect(bubble()?.textContent).toBe('Selected value')
      trigger.setAttribute('aria-expanded', 'true')
      await Promise.resolve()
      expect(bubble()).toBeNull()
      trigger.dispatchEvent(new Event(event, { bubbles: true }))
      vi.advanceTimersByTime(400)
      expect(bubble()).toBeNull()
      trigger.setAttribute('aria-expanded', 'false')
      trigger.dispatchEvent(new Event('pointerout', { bubbles: true }))
    }
    trigger.removeAttribute('aria-haspopup')
    trigger.setAttribute('aria-expanded', 'true')
    trigger.dispatchEvent(new Event('pointerover', { bubbles: true }))
    vi.advanceTimersByTime(400)
    expect(bubble()?.textContent).toBe('Selected value')
  },
)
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

it.each(['focusin', 'pointerover'])(
  'follows live sort hints during and after %s',
  async (event) => {
    document.body.innerHTML =
      '<button title="Newest first" data-tip="Newest first" aria-describedby="help">Date</button>'
    const button = document.querySelector('button')!
    boot()
    button.dispatchEvent(new Event(event, { bubbles: true }))
    button.title = button.dataset.tip = 'Oldest first'
    await vi.advanceTimersByTimeAsync(400)
    const bubble = document.querySelector('[role="tooltip"]')!
    expect(bubble.textContent).toBe('Oldest first')
    expect(button.title).toBe('')
    expect(button.getAttribute('aria-describedby')).toBe('help gitgt-hover-tooltip')
    button.dataset.tip = 'Opening history'
    await Promise.resolve()
    expect(bubble.textContent).toBe('Opening history')
    delete button.dataset.tip
    await Promise.resolve()
    expect(bubble.textContent).toBe('Oldest first')
    button.dispatchEvent(
      new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
    )
    expect(button.title).toBe('Oldest first')
    expect(button.getAttribute('aria-describedby')).toBe('help')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    button.title = 'Other'
    await Promise.resolve()
    expect(button.title).toBe('Other')
    expect(vi.getTimerCount()).toBe(0)
  },
)

it('tracks a title added or removed from the active target without reviving a cleared hint', async () => {
  document.body.innerHTML = '<button data-tip="State">Date</button>'
  const button = document.querySelector('button')!
  boot()
  button.focus()
  vi.advanceTimersByTime(400)
  button.title = 'Added'
  delete button.dataset.tip
  await Promise.resolve()
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Added')
  expect(button.title).toBe('')
  button.removeAttribute('title')
  await Promise.resolve()
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  expect(button.hasAttribute('aria-describedby')).toBe(false)
  expect(button.hasAttribute('title')).toBe(false)
})

it('respects title updates even when dismissed in the same turn', () => {
  document.body.innerHTML = '<button>Date</button>'
  const button = document.querySelector('button')!
  boot()
  for (const title of ['Changed', '', null]) {
    button.title = 'Initial'
    button.dispatchEvent(new Event('pointerover', { bubbles: true }))
    if (title === null) button.removeAttribute('title')
    else button.title = title
    document.dispatchEvent(new Event('scroll'))
    expect(button.getAttribute('title')).toBe(title)
    expect(vi.getTimerCount()).toBe(0)
  }
})

it('keeps the next control independent of the previous hint and cleans up a removed target', async () => {
  document.body.innerHTML =
    '<div><button title="A">Date</button><button aria-label="B"><svg></svg></button></div>'
  const [first, second] = document.querySelectorAll('button')
  boot()
  first.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  first.title = 'A2'
  second.dispatchEvent(new Event('pointerover', { bubbles: true }))
  expect(first.title).toBe('A2')
  first.title = 'A3'
  await vi.advanceTimersByTimeAsync(400)
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('B')
  second.setAttribute('aria-label', 'B2')
  await Promise.resolve()
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('B2')
  second.remove()
  await Promise.resolve()
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  expect(second.hasAttribute('title')).toBe(false)
  expect(second.hasAttribute('aria-describedby')).toBe(false)
  expect(first.title).toBe('A3')
  expect(vi.getTimerCount()).toBe(0)
})

it('repositions an unchanged tooltip after its target moves', async () => {
  document.body.innerHTML =
    '<button aria-label="Graph icon" data-tip="Graph action"><svg></svg></button>'
  const button = document.querySelector<HTMLButtonElement>('button')!
  let rect = { left: 40, right: 60, top: 16, bottom: 36, width: 20, height: 20 }
  vi.spyOn(button, 'getBoundingClientRect').mockImplementation(() => rect as DOMRect)
  boot()
  button.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  const bubble = document.querySelector<HTMLElement>('[role="tooltip"]')!
  expect(bubble.textContent).toBe('Graph action')
  expect(bubble.style.left).toBe('40px')
  expect(bubble.style.top).toBe('40px')

  rect = { left: 140, right: 160, top: 100, bottom: 120, width: 20, height: 20 }
  button.setAttribute('aria-label', 'Renamed graph icon')
  await Promise.resolve()
  expect(bubble.textContent).toBe('Graph action')
  expect(bubble.style.left).toBe('140px')
  expect(bubble.style.top).toBe('124px')
})

it('leaves empty and absent titles distinct after Escape and blur', async () => {
  document.body.innerHTML =
    '<button title="" data-tip="A">Date</button><button aria-label="B"><svg></svg></button>'
  const [first, second] = document.querySelectorAll('button')
  boot()
  first.focus()
  vi.advanceTimersByTime(400)
  first.setAttribute('aria-label', 'Changed')
  await Promise.resolve()
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('A')
  first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  expect(first.getAttribute('title')).toBe('')
  second.focus()
  vi.advanceTimersByTime(400)
  second.blur()
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  expect(second.hasAttribute('title')).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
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

it('does not collect text from entire untruncated views on hover', () => {
  document.body.innerHTML = '<main><section><span>Row</span></section></main>'
  const view = document.querySelector('main')!
  const text = vi.spyOn(view, 'textContent', 'get')
  boot()
  view.querySelector('span')!.dispatchEvent(new Event('pointerover', { bubbles: true }))
  vi.advanceTimersByTime(400)
  expect(text).not.toHaveBeenCalled()
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
})
