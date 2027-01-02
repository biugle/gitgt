// Keep internal moves independent of the WebView's OS file-drop session.
export function trackInternalDrag(
  down: PointerEvent,
  source: HTMLElement,
  // Zero cancels the gesture. The count belongs to the batch captured at drag start.
  start: () => number,
  over: (target: Element | null, event: PointerEvent) => void,
  drop: (target: Element, event: PointerEvent) => void,
  end: () => void,
) {
  const threshold = 5
  const drag = new AbortController()
  const options = { signal: drag.signal, capture: true }
  let ghost: HTMLElement | undefined
  function finish() {
    if (drag.signal.aborted) return
    drag.abort()
    ghost?.remove()
    end()
  }
  function cancel(event: PointerEvent) {
    if (event.pointerId === down.pointerId) finish()
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return
    if (!source.isConnected || event.buttons !== 1) return finish()
    const x = event.clientX - down.clientX,
      y = event.clientY - down.clientY
    if (!ghost) {
      if (Math.hypot(x, y) < threshold) return
      const count = start()
      if (!count) return finish()
      const rect = source.getBoundingClientRect()
      ghost = source.cloneNode(true) as HTMLElement
      ghost.removeAttribute('data-drag-source')
      ghost.inert = true
      if (count > 1) ghost.dataset.dragCount = String(count)
      ghost.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;opacity:.8;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`
      document.body.append(ghost)
    }
    event.preventDefault()
    ghost.style.transform = `translate(${x}px,${y}px)`
    over(document.elementFromPoint(event.clientX, event.clientY), event)
  }
  function release(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return
    try {
      if (!source.isConnected) return
      // A fast flick can arrive as down/up without an intermediate move in WKWebView.
      if (
        ghost ||
        (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) >= threshold &&
          start())
      ) {
        const target = document.elementFromPoint(event.clientX, event.clientY)
        if (target) drop(target, event)
      }
    } finally {
      finish()
    }
  }
  // Capturing blur also catches focus moving between rows during mousedown.
  window.addEventListener('blur', finish, { signal: drag.signal })
  source.addEventListener('lostpointercapture', cancel, options)
  window.addEventListener('pointercancel', cancel, options)
  window.addEventListener('pointermove', move, options)
  window.addEventListener('pointerup', release, options)
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        finish()
      }
    },
    options,
  )
  return finish
}

export function bindInternalDrag(signal: AbortSignal) {
  let stop: (() => void) | undefined
  document.addEventListener(
    'pointerdown',
    (down) => {
      if (!down.isPrimary || down.button !== 0 || !(down.target instanceof Element)) return
      stop?.()
      const source = down.target.closest<HTMLElement>(
        '.repository-tab[draggable=true],.repository-group[draggable=true]',
      )
      if (!source) return
      let transfer: DataTransfer | undefined
      let target: Element | null = null
      source.draggable = false
      const dispatch = (
        to: Element,
        type: string,
        point: MouseEvent,
        relatedTarget?: Element | null,
      ) =>
        to.dispatchEvent(
          new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
            clientX: point.clientX,
            clientY: point.clientY,
            relatedTarget,
          }),
        )
      stop = trackInternalDrag(
        down,
        source,
        () => {
          transfer = new DataTransfer()
          return Number(dispatch(source, 'dragstart', down))
        },
        (over, move) => {
          if (target && target !== over) dispatch(target, 'dragleave', move, over)
          target = over
          if (target) dispatch(target, 'dragover', move)
        },
        (over, up) => {
          if (!dispatch(over, 'dragover', up)) dispatch(over, 'drop', up)
          const blockClick = (event: Event) => {
            event.preventDefault()
            event.stopImmediatePropagation()
          }
          window.addEventListener('click', blockClick, { capture: true, once: true, signal })
          setTimeout(() => window.removeEventListener('click', blockClick, true), 0)
        },
        () => {
          if (transfer) {
            if (target) dispatch(target, 'dragleave', down)
            dispatch(source, 'dragend', down)
          }
          source.draggable = true
          stop = undefined
        },
      )
    },
    { signal, capture: true },
  )
  signal.addEventListener('abort', () => stop?.(), { once: true })
}
