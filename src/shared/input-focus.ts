/** Programmatic/keyboard focus starts at the end; real pointer placement stays native. */
export function installInputFocus(root: HTMLElement): () => void {
  const controller = new AbortController()
  let pointerTarget: Element | null = null
  root.addEventListener(
    'pointerdown',
    (event) => {
      pointerTarget =
        event.target instanceof Element ? event.target.closest('input,textarea') : null
    },
    { capture: true, signal: controller.signal },
  )
  root.addEventListener(
    'keydown',
    () => {
      pointerTarget = null
    },
    { capture: true, signal: controller.signal },
  )
  root.addEventListener(
    'focusin',
    (event) => {
      const field = event.target
      if (
        (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
        field !== pointerTarget &&
        field.selectionStart !== null
      ) {
        field.setSelectionRange(field.value.length, field.value.length)
      }
    },
    { signal: controller.signal },
  )
  return () => controller.abort()
}
