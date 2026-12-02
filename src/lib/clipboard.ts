/** Write text through the modern API or the system WebView's legacy copy command. */
export async function writeClipboard(text: string): Promise<void> {
  let apiError: unknown
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch (error) {
      apiError = error
    }
  }
  if (typeof document.execCommand !== 'function')
    throw apiError instanceof Error ? apiError : new Error('Clipboard is unavailable')
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null
  let inputSelection:
    | {
        start: number | null
        end: number | null
        direction: 'forward' | 'backward' | 'none' | null
      }
    | undefined
  if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) {
    try {
      inputSelection = {
        start: focused.selectionStart,
        end: focused.selectionEnd,
        direction: focused.selectionDirection,
      }
    } catch {
      /* Some input types do not expose a text selection. */
    }
  }
  const selection = document.getSelection(),
    ranges: Range[] = []
  if (selection)
    for (let index = 0; index < selection.rangeCount; index++)
      ranges.push(selection.getRangeAt(index).cloneRange())
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.tabIndex = -1
  field.setAttribute('aria-hidden', 'true')
  field.dataset.clipboardFallback = ''
  field.style.cssText =
    'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;border:0;padding:0;font-size:16px;pointer-events:none'
  document.body.append(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    if (!document.execCommand('copy'))
      throw apiError instanceof Error ? apiError : new Error('Could not copy to the clipboard')
  } finally {
    field.remove()
    if (focused?.isConnected) focused.focus({ preventScroll: true })
    if (
      inputSelection &&
      (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) &&
      inputSelection.start !== null &&
      inputSelection.end !== null
    ) {
      try {
        focused.setSelectionRange(
          inputSelection.start,
          inputSelection.end,
          inputSelection.direction ?? undefined,
        )
      } catch {
        /* The focused input type may have changed while copying. */
      }
    } else if (selection) {
      selection.removeAllRanges()
      for (const range of ranges) selection.addRange(range)
    }
  }
}
