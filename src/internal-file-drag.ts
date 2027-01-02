// Native WebView file drops take ownership of OS drag sessions. Keep internal
// row moves inside the page, feeding the same payloads to the existing targets.
export function bindInternalDrag(signal: AbortSignal) {
  let stop: (() => void) | undefined
  document.addEventListener(
    'pointerdown',
    (down) => {
      if (!down.isPrimary || down.button !== 0 || !(down.target instanceof Element)) return
      stop?.()
      const source = down.target.closest<HTMLElement>(
        '.repository-tab[draggable=true],.repository-group[draggable=true],.git-file-row[draggable=true]',
      )
      if (!source) return
      const drag = new AbortController()
      let transfer: DataTransfer | undefined
      let target: Element | null = null
      let ghost: HTMLElement | undefined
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
      const finish = () => {
        drag.abort()
        ghost?.remove()
        if (transfer) {
          if (target) dispatch(target, 'dragleave', down)
          dispatch(source, 'dragend', down)
        }
        source.draggable = true
        stop = undefined
      }
      stop = finish
      const options = { signal: drag.signal, capture: true }
      window.addEventListener('blur', finish, options)
      window.addEventListener('pointercancel', finish, options)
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
      window.addEventListener(
        'pointermove',
        (move) => {
          if (move.pointerId !== down.pointerId) return
          if (!source.isConnected || move.buttons !== 1) return finish()
          if (!transfer) {
            if (Math.hypot(move.clientX - down.clientX, move.clientY - down.clientY) < 5) return
            transfer = new DataTransfer()
            if (!dispatch(source, 'dragstart', down)) return finish()
            ghost = source.cloneNode(true) as HTMLElement
            ghost.removeAttribute('data-drag-source')
            ghost.inert = true
            const rect = source.getBoundingClientRect()
            ghost.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;opacity:.8;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`
            document.body.append(ghost)
          }
          move.preventDefault()
          ghost!.style.transform = `translate(${move.clientX - down.clientX}px,${move.clientY - down.clientY}px)`
          const over = document.elementFromPoint(move.clientX, move.clientY)
          if (target && target !== over) dispatch(target, 'dragleave', move, over)
          target = over
          if (target) dispatch(target, 'dragover', move)
        },
        options,
      )
      window.addEventListener(
        'pointerup',
        (up) => {
          if (up.pointerId !== down.pointerId) return
          if (transfer) {
            const over = document.elementFromPoint(up.clientX, up.clientY)
            if (over && !dispatch(over, 'dragover', up)) dispatch(over, 'drop', up)
            const blockClick = (event: Event) => {
              event.preventDefault()
              event.stopImmediatePropagation()
            }
            window.addEventListener('click', blockClick, { capture: true, once: true, signal })
            setTimeout(() => window.removeEventListener('click', blockClick, true), 0)
          }
          finish()
        },
        options,
      )
    },
    { signal, capture: true },
  )
  signal.addEventListener('abort', () => stop?.(), { once: true })
}
