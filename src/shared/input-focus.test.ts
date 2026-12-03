import { expect, it } from 'vitest'
import { installInputFocus } from './input-focus'
it('ends programmatic focus, preserves pointer placement, and releases its listeners', () => {
  const root = document.createElement('div'),
    first = document.createElement('input'),
    second = document.createElement('input')
  first.value = second.value = 'repository/branch'
  root.append(first, second)
  document.body.append(root)
  const stop = installInputFocus(root)
  first.focus()
  expect(first.selectionStart).toBe(first.value.length)
  second.setSelectionRange(0, 0)
  second.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  second.focus()
  expect(second.selectionStart).toBe(0)
  root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  first.focus()
  expect(first.selectionStart).toBe(first.value.length)
  stop()
  first.blur()
  first.setSelectionRange(0, 0)
  first.focus()
  expect(first.selectionStart).toBe(0)
  root.remove()
})
