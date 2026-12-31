import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enhanceSelects } from './select-control'
let dispose: (() => void) | undefined
beforeEach(() => {
  document.body.innerHTML =
    '<div id="controls"><select aria-label="Font" data-preference="font"><option value="system">System</option><option value="mono">Mono</option><option value="serif" disabled>Serif</option></select><button id="other">Other</button></div>'
})
afterEach(() => dispose?.())
it('commits keyboard choices through native change events and retains focus', () => {
  const root = document.querySelector<HTMLElement>('#controls')!
  const select = root.querySelector('select')!
  const changed = vi.fn()
  select.addEventListener('change', changed)
  dispose = enhanceSelects(root)
  const trigger = root.querySelector<HTMLButtonElement>('.select-trigger')!
  trigger.click()
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(document.activeElement).toBe(trigger)
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(select.value).toBe('mono')
  expect(changed).toHaveBeenCalledOnce()
  expect(document.activeElement).toBe(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  trigger.click()
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(select.value).toBe('mono')
})
it('closes outside, honors disabled fieldsets, and removes listeners on disposal', () => {
  const root = document.querySelector<HTMLElement>('#controls')!
  root.insertAdjacentHTML(
    'beforeend',
    '<fieldset disabled><select aria-label="Disabled"><option>A</option></select></fieldset>',
  )
  dispose = enhanceSelects(root)
  const trigger = root.querySelector<HTMLButtonElement>('.select-trigger')!
  expect(root.querySelector<HTMLButtonElement>('fieldset .select-trigger')!.disabled).toBe(true)
  trigger.click()
  document.querySelector('#other')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  dispose()
  trigger.click()
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
})
it('updates async options and disabled state without replacing the focused trigger', async () => {
  const root = document.querySelector<HTMLElement>('#controls')!
  const select = root.querySelector('select')!
  select.replaceChildren()
  select.disabled = true
  dispose = enhanceSelects(root)
  const trigger = root.querySelector<HTMLButtonElement>('.select-trigger')!
  expect(trigger.disabled).toBe(true)
  select.innerHTML = '<option value="main">main</option><option value="topic">topic</option>'
  select.disabled = false
  await Promise.resolve()
  expect(trigger.disabled).toBe(false)
  expect(trigger.textContent).toContain('main')
  trigger.click()
  const option = [...document.querySelectorAll<HTMLElement>('.select-option')].find(
    (item) => item.title === 'topic',
  )!
  option.querySelector('span')!.click()
  expect(select.value).toBe('topic')
  expect(document.activeElement).toBe(trigger)
  select.disabled = true
  await Promise.resolve()
  expect(trigger.disabled).toBe(true)
  dispose()
  select.innerHTML = '<option>late</option>'
  select.disabled = false
  await Promise.resolve()
  expect(trigger.disabled).toBe(true)
  expect(trigger.textContent).toContain('topic')
})
it('keeps keyboard navigation on the same choice when late results refresh an open list', async () => {
  const root = document.querySelector<HTMLElement>('#controls')!
  const select = root.querySelector('select')!
  dispose = enhanceSelects(root)
  const trigger = root.querySelector<HTMLButtonElement>('.select-trigger')!
  const press = (key: string) => trigger.dispatchEvent(new KeyboardEvent('keydown', { key }))
  trigger.click()
  press('ArrowDown')
  for (const [value, expected] of [
    ['mono', 'Mono'],
    ['late', 'System'],
  ]) {
    select.innerHTML = `<option value="${value}">Mono</option><option value="system" selected>System</option>`
    await Promise.resolve()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(
      document.getElementById(trigger.getAttribute('aria-activedescendant')!)?.textContent,
    ).toBe(expected)
    expect(document.activeElement).toBe(trigger)
    expect(select.value).toBe('system')
  }
  press('ArrowUp')
  press('Enter')
  expect(select.value).toBe('late')
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
})
it('tracks fieldset availability and retains native programmatic changes', async () => {
  const root = document.querySelector<HTMLElement>('#controls')!
  root.innerHTML =
    '<fieldset disabled><select><option value="a">A</option><option value="b">B</option></select></fieldset>'
  dispose = enhanceSelects(root)
  const fieldset = root.querySelector('fieldset')!,
    select = root.querySelector('select')!,
    trigger = root.querySelector<HTMLButtonElement>('.select-trigger')!
  fieldset.disabled = false
  await Promise.resolve()
  expect(trigger.disabled).toBe(false)
  select.value = 'b'
  select.dispatchEvent(new Event('change', { bubbles: true }))
  expect(trigger.textContent).toContain('B')
})

it('retains the complete group label for compact grouped model choices', () => {
  const root = document.querySelector<HTMLElement>('#controls')!
  root.innerHTML = '<select><optgroup label="Native"><option>Default</option></optgroup></select>'
  const group = document.createElement('optgroup')
  group.label = 'LongProviderName'.repeat(5)
  group.append(new Option('Model', 'model'))
  root.querySelector('select')!.append(group)
  dispose = enhanceSelects(root)
  const heading = document.querySelectorAll<HTMLElement>('.select-group-label')[1]
  expect(heading.textContent).toBe(group.label)
  expect(heading.dataset.tip).toBe(group.label)
})

it('keeps multiple select choices open and synchronizes all selected values', () => {
  const root = document.querySelector<HTMLElement>('#controls')!
  root.innerHTML =
    '<select multiple aria-label="Agents"><option value="codex">Codex</option><option value="claude">Claude</option><option value="open">OpenCode</option></select>'
  const select = root.querySelector('select')!
  const changed = vi.fn()
  select.addEventListener('change', changed)
  dispose = enhanceSelects(root)
  const trigger = root.querySelector<HTMLButtonElement>('.select-trigger')!
  trigger.click()
  const options = [...document.querySelectorAll<HTMLElement>('.select-option')]
  options[0].click()
  options[1].click()
  expect([...select.selectedOptions].map((option) => option.value)).toEqual(['codex', 'claude'])
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(trigger.textContent).toContain('Codex, Claude')
  expect(changed).toHaveBeenCalledTimes(2)
})

it('skips disabled option groups for pointer, arrows, typeahead and boundary keys', async () => {
  const root = document.querySelector<HTMLElement>('#controls')!
  root.innerHTML =
    '<select><optgroup disabled label="A"><option>Blocked</option></optgroup><option selected>Middle</option><optgroup disabled label="B"><option>Last</option></optgroup></select>'
  const select = root.querySelector('select')!
  const change = vi.fn()
  select.addEventListener('change', change)
  dispose = enhanceSelects(root)
  const trigger = root.querySelector<HTMLButtonElement>('.select-trigger')!
  const press = (key: string) =>
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp', 'b', 'l']) {
    trigger.click()
    press(key)
    expect(
      document.getElementById(trigger.getAttribute('aria-activedescendant')!)?.textContent,
    ).toBe('Middle')
    press('Escape')
  }
  trigger.click()
  const option = document.querySelector<HTMLElement>('[role="option"]')!
  expect(option.getAttribute('aria-disabled')).toBe('true')
  option.click()
  expect(change).not.toHaveBeenCalled()
  select.querySelector('optgroup')!.disabled = false
  await Promise.resolve()
  trigger.click()
  press('Home')
  press('Enter')
  expect(select.value).toBe('Blocked')
  expect(change).toHaveBeenCalledOnce()
})
