export function presentDialog(dialog: HTMLDialogElement): () => void {
  let dismiss = () => {}
  const outside = (event: MouseEvent) => {
    if (event.target !== dialog) return
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dismiss()
  }
  if (typeof dialog.showModal === 'function') {
    dialog.showModal()
    dismiss = () => {
      dialog.removeEventListener('click', outside)
      if (dialog.open) dialog.close()
    }
    dialog.addEventListener('click', outside)
    return dismiss
  }
  // Older system WebViews need a small modal fallback, not another UI dependency.
  dialog.setAttribute('open', '')
  dialog.setAttribute('aria-modal', 'true')
  dialog.classList.add('dialog-fallback')
  document.body.classList.add('dialog-fallback-active')
  const controls = () =>
    Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]',
      ),
    )
  const keydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    } else if (event.key === 'Tab') {
      const items = controls(),
        first = items[0],
        last = items.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
  }
  dismiss = () => {
    dialog.removeEventListener('click', outside)
    dialog.removeEventListener('keydown', keydown)
    document.body.classList.remove('dialog-fallback-active')
    dialog.removeAttribute('open')
  }
  dialog.addEventListener('keydown', keydown)
  dialog.addEventListener('click', outside)
  controls()[0]?.focus()
  return dismiss
}
