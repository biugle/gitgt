import { expect, it, vi } from 'vitest'
import { presentDialog } from './dialog'
import { dismissOnBackdrop } from '../features/git/components/dialogBackdrop'

it('dismisses only for a backdrop event and can retain a busy dialog', () => {
  const backdrop = new EventTarget()
  const panel = new EventTarget()
  const dismiss = vi.fn()
  dismissOnBackdrop({ target: panel, currentTarget: backdrop }, dismiss)
  expect(dismiss).not.toHaveBeenCalled()
  dismissOnBackdrop({ target: backdrop, currentTarget: backdrop }, dismiss)
  expect(dismiss).toHaveBeenCalledOnce()
  dismissOnBackdrop({ target: backdrop, currentTarget: backdrop }, dismiss, false)
  expect(dismiss).toHaveBeenCalledOnce()
})

it('routes a native dialog backdrop click through cancellable dismissal', () => {
  const dialog = document.createElement('dialog')
  let open = false
  dialog.showModal = vi.fn(() => {
    open = true
    dialog.setAttribute('open', '')
  })
  dialog.close = vi.fn(() => {
    open = false
    dialog.removeAttribute('open')
  })
  Object.defineProperty(dialog, 'open', { get: () => open })
  const cancel = vi.fn((event: Event) => event.preventDefault())
  dialog.addEventListener('cancel', cancel)
  const dismiss = presentDialog(dialog)

  dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  expect(dialog.close).not.toHaveBeenCalled()
  expect(cancel).toHaveBeenCalledOnce()

  dialog.removeEventListener('cancel', cancel)
  dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  expect(dialog.close).toHaveBeenCalledOnce()
  dismiss()
})
