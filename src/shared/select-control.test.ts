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
