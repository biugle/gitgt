type TextField = HTMLInputElement | HTMLTextAreaElement

function textField(target: EventTarget | null): TextField | null {
  if (!(target instanceof Element)) return null
  const field = target.closest('input,textarea')
  return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null
}

function moveCaretToEnd(field: TextField) {
  try {
    if (field.selectionStart === null) return false
    field.setSelectionRange(field.value.length, field.value.length)
    return true
  } catch {
    return false
  }
}

// WebKit can replace an exact search term when the submit button takes focus.
// Single-line text fields hold Git terms, paths or names. Prose editors opt in.
function preserveLiteralInput(field: TextField) {
  if (field instanceof HTMLInputElement) {
    if (field.type !== 'text' && field.type !== 'search') return
  } else if (!field.hasAttribute('data-verbatim')) return
  if (!field.hasAttribute('autocapitalize')) field.setAttribute('autocapitalize', 'none')
  if (!field.hasAttribute('autocorrect')) field.setAttribute('autocorrect', 'off')
  if (!field.hasAttribute('spellcheck')) field.setAttribute('spellcheck', 'false')
}

/** First focus starts at the end; a later pointer click keeps its native caret position. */
export function installInputFocus(root: HTMLElement | Document, signal?: AbortSignal): () => void {
  const controller = new AbortController()
  let pointerTarget: Element | null = null
  const clearPointerTarget = () => {
    pointerTarget = null
  }
  const detachFromParent = () => controller.abort()
  if (signal?.aborted) controller.abort()
  else signal?.addEventListener('abort', detachFromParent, { once: true })

  root.addEventListener(
    'pointerdown',
    (event) => {
      const field = textField(event.target)
      if (!field || field.matches(':disabled')) {
        pointerTarget = null
        return
      }
      pointerTarget = field
      const ownerDocument = root instanceof Document ? root : root.ownerDocument
      if (field === ownerDocument.activeElement || !field.value || !moveCaretToEnd(field)) return
      event.preventDefault()
      field.focus()
      moveCaretToEnd(field)
      pointerTarget = null
    },
    { capture: true, signal: controller.signal },
  )
  root.addEventListener('pointerup', clearPointerTarget, {
    capture: true,
    signal: controller.signal,
  })
  root.addEventListener('pointercancel', clearPointerTarget, {
    capture: true,
    signal: controller.signal,
  })
  root.addEventListener('keydown', clearPointerTarget, {
    capture: true,
    signal: controller.signal,
  })
  root.addEventListener(
    'focusin',
    (event) => {
      const field = event.target
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return
      preserveLiteralInput(field)
      if (field !== pointerTarget) moveCaretToEnd(field)
    },
    { capture: true, signal: controller.signal },
  )

  return () => {
    controller.abort()
    signal?.removeEventListener('abort', detachFromParent)
  }
}
