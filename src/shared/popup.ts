export type PopupPoint = { x: number; y: number }
export type PopupAnchor = { left: number; right: number; top: number; bottom: number }
export function popupPosition(
  size: { width: number; height: number },
  point: PopupPoint,
  viewport: { width: number; height: number },
  anchor?: PopupAnchor,
  align: 'start' | 'end' = 'start',
) {
  const gap = 4,
    edge = 8
  const below = anchor ? Math.max(0, viewport.height - anchor.bottom - gap - edge) : 0
  const above = anchor ? Math.max(0, anchor.top - gap - edge) : 0
  const side = anchor && size.height > below && above > below ? 'above' : 'below'
  const maxHeight = anchor ? (side === 'above' ? above : below) : viewport.height - edge * 2
  const height = Math.min(size.height, maxHeight)
  const x = anchor ? (align === 'end' ? anchor.right - size.width : anchor.left) : point.x
  const y = anchor ? (side === 'above' ? anchor.top - gap - height : anchor.bottom + gap) : point.y
  return {
    x: Math.max(edge, Math.min(x, viewport.width - size.width - edge)),
    y: Math.max(edge, Math.min(y, viewport.height - height - edge)),
    maxHeight: Math.max(0, maxHeight),
    side,
  }
}

/** Convert viewport placement to the actual fixed containing block, including fallback dialogs. */
export function positionPopup(
  element: HTMLElement,
  point: PopupPoint,
  anchor?: PopupAnchor,
  align: 'start' | 'end' = 'start',
  heightLimit = window.innerHeight - 16,
) {
  Object.assign(element.style, {
    position: 'fixed',
    boxSizing: 'border-box',
    margin: '0',
    right: 'auto',
    bottom: 'auto',
    left: '0px',
    top: '0px',
    maxHeight: `${Math.min(heightLimit, window.innerHeight - 16)}px`,
  })
  let bounds = element.getBoundingClientRect()
  const css = getComputedStyle(element)
  const scaleX = bounds.width / (parseFloat(css.width) || element.offsetWidth || bounds.width || 1)
  const scaleY =
    bounds.height / (parseFloat(css.height) || element.offsetHeight || bounds.height || 1)
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  let position = popupPosition(bounds, point, viewport, anchor, align)
  element.style.maxHeight = `${Math.min(heightLimit, position.maxHeight / (scaleY || 1))}px`
  bounds = element.getBoundingClientRect()
  position = popupPosition(bounds, point, viewport, anchor, align)
  element.style.left = `${(position.x - bounds.left) / (scaleX || 1)}px`
  element.style.top = `${(position.y - bounds.top) / (scaleY || 1)}px`
  element.dataset.side = position.side
}
