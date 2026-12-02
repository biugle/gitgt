export function presentDialog(dialog: HTMLDialogElement): () => void {
  if (typeof dialog.showModal === 'function') {
    dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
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
  dialog.addEventListener('keydown', keydown)
  controls()[0]?.focus()
  return () => {
    dialog.removeEventListener('keydown', keydown)
    document.body.classList.remove('dialog-fallback-active')
    dialog.removeAttribute('open')
  }
}
