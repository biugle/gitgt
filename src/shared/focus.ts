export function captureControlFocus(
  root: HTMLElement,
  attributes: readonly string[],
): string | null {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !root.contains(active)) return null
  const attribute = attributes.find((name) => active.hasAttribute(name))
  return attribute
    ? '[' + attribute + '="' + CSS.escape(active.getAttribute(attribute) || '') + '"]:not(select)'
    : null
}
export function restoreControlFocus(root: HTMLElement, selector: string | null): void {
  if (selector) root.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
}
