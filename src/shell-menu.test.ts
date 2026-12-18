import { expect, it } from 'vitest'
import { renderMenu } from './shell-menu'

it('closes a native menu when a click lands on its backdrop element', () => {
  let dialog: HTMLDialogElement | undefined
  let dismiss = () => {}
  let closed = 0
  renderMenu(
    {
      current: () => dialog,
      mount: () => undefined,
      parent: () => false,
      register: (node, cleanup) => {
        dialog = node
        dismiss = cleanup
      },
      close: () => closed++,
      pop: () => {},
      nested: () => {},
    },
    'Project',
    [{ label: 'Open', action: () => {} }],
    { x: 20, y: 20 },
    undefined,
    null,
  )

  dialog!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  expect(closed).toBe(1)
  dismiss()
  dialog!.remove()
})

it('updates an open action in place when its owner becomes ready and disposes the listener', () => {
  let ready = false
  let dialog: HTMLDialogElement | undefined
  let dismiss = () => {}
  renderMenu(
    {
      current: () => dialog,
      mount: () => undefined,
      parent: () => false,
      register: (node, cleanup) => {
        dialog = node
        dismiss = cleanup
      },
      close: () => {},
      pop: () => {},
      nested: () => {},
    },
    'Git',
    [{ label: 'Commit', action: () => {}, isEnabled: () => ready }],
    { x: 20, y: 20 },
    undefined,
    null,
  )
  const button = dialog!.querySelector<HTMLButtonElement>('button')!
  expect(button.disabled).toBe(true)
  ready = true
  window.dispatchEvent(new Event('gitgt:menu-state'))
  expect(dialog!.querySelector('button')).toBe(button)
  expect(button.disabled).toBe(false)
  ready = false
  window.dispatchEvent(new Event('gitgt:menu-state'))
  expect(button.disabled).toBe(true)
  dismiss()
  ready = true
  window.dispatchEvent(new Event('gitgt:menu-state'))
  expect(button.disabled).toBe(true)
  dialog!.remove()
})

it('renders leading menu icons as hidden decorative accent glyphs', () => {
  let dialog: HTMLDialogElement | undefined
  let dismiss = () => {}
  renderMenu(
    {
      current: () => dialog,
      mount: () => undefined,
      parent: () => false,
      register: (node, cleanup) => {
        dialog = node
        dismiss = cleanup
      },
      close: () => {},
      pop: () => {},
      nested: () => {},
    },
    'Worktree',
    [{ label: 'Create worktree', action: () => {}, icon: 'worktreeCreate' }],
    { x: 20, y: 20 },
    undefined,
    null,
  )

  const button = dialog!.querySelector<HTMLButtonElement>('[data-menu]')!
  const glyph = button.querySelector<HTMLElement>('.repository-menu-icon')!
  expect(button.classList.contains('menu-icon-row')).toBe(true)
  expect(glyph.innerHTML).toContain('<svg')
  expect(glyph.getAttribute('aria-hidden')).toBe('true')
  dismiss()
  dialog!.remove()
})
