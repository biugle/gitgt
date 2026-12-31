import { expect, it } from 'vitest'
import { installInputFocus } from './input-focus'

it.each(['text', 'search', 'textarea'])(
  'keeps %s input literal on pointer and keyboard focus',
  (type) => {
    const root = document.createElement('div')
    const stop = installInputFocus(root)
    document.body.append(root)
    try {
      for (const value of ['', 'feature/qa-10', 'region', 'src/file10.ts']) {
        const field = document.createElement(type === 'textarea' ? 'textarea' : 'input')
        if (field instanceof HTMLInputElement) field.type = type
        else field.dataset.verbatim = ''
        field.value = value
        root.append(field)
        if (value !== 'region')
          field.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }))
        field.focus()
        expect(field.value).toBe(value)
        expect(field.getAttribute('autocapitalize')).toBe('none')
        expect(field.getAttribute('autocorrect')).toBe('off')
        expect(field.getAttribute('spellcheck')).toBe('false')
        field.dispatchEvent(new Event('pointerup', { bubbles: true }))
      }
    } finally {
      stop()
      root.remove()
    }
  },
)

it('respects explicit editing choices and leaves prose, secrets and other controls alone', () => {
  const root = document.createElement('div')
  root.innerHTML = `<textarea></textarea><input type="password"><input type="number">
    <input autocapitalize="sentences" autocorrect="on" spellcheck="true">`
  document.body.append(root)
  const stop = installInputFocus(root)
  try {
    for (const field of root.querySelectorAll<HTMLElement>('input,textarea')) {
      const before = field.outerHTML
      field.focus()
      expect(field.outerHTML).toBe(before)
    }
  } finally {
    stop()
    root.remove()
  }
})

it('defaults first focus to the end, then preserves an intentional pointer position', () => {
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
  const firstPointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
  second.dispatchEvent(firstPointerDown)
  expect(firstPointerDown.defaultPrevented).toBe(true)
  expect(document.activeElement).toBe(second)
  expect(second.selectionStart).toBe(second.value.length)

  second.setSelectionRange(0, 0)
  second.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }))
  expect(second.selectionStart).toBe(0)
  second.dispatchEvent(new Event('pointerup', { bubbles: true }))

  root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  second.blur()
  first.focus()
  expect(first.selectionStart).toBe(first.value.length)
  stop()
  first.blur()
  first.setSelectionRange(0, 0)
  first.focus()
  expect(first.selectionStart).toBe(0)
  root.remove()
})

it('releases focus listeners with the app lifecycle', () => {
  const root = document.createElement('div')
  const field = document.createElement('input')
  field.value = 'saved value'
  root.append(field)
  document.body.append(root)
  const lifecycle = new AbortController()
  installInputFocus(root, lifecycle.signal)
  lifecycle.abort()
  field.setSelectionRange(0, 0)
  field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
  expect(field.selectionStart).toBe(0)
  root.remove()
})

it('moves textarea focus to the end, then preserves an explicit caret click', () => {
  const root = document.createElement('div')
  const field = document.createElement('textarea')
  field.value = 'first line\nsecond line'
  root.append(field)
  document.body.append(root)
  const stop = installInputFocus(root)

  field.focus()
  expect(field.selectionStart).toBe(field.value.length)
  field.blur()

  field.setSelectionRange(0, 0)
  const initialPointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
  field.dispatchEvent(initialPointerDown)
  expect(initialPointerDown.defaultPrevented).toBe(true)
  expect(document.activeElement).toBe(field)
  expect(field.selectionStart).toBe(field.value.length)
  field.dispatchEvent(new Event('pointerup', { bubbles: true }))

  field.setSelectionRange(3, 3)
  const explicitPointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
  field.dispatchEvent(explicitPointerDown)
  expect(explicitPointerDown.defaultPrevented).toBe(false)
  expect(field.selectionStart).toBe(3)

  stop()
  root.remove()
})
