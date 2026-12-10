export function dismissOnBackdrop(
  event: { target: EventTarget | null; currentTarget: EventTarget },
  dismiss: () => void,
  enabled = true,
): void {
  if (enabled && event.target === event.currentTarget) dismiss()
}

export function blockEscapeDismissal(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
}
