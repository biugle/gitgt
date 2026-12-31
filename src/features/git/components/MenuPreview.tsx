import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'
import { positionPopup } from '../../../shared/popup'
import { isCompositionKey } from '../../../shared/keyboard'
import type { MenuItem } from './ContextMenu'

type Target = { index: number; button: HTMLButtonElement; focus: boolean }

/** A non-actionable detail view, outside both the action button and the scrolling menu rows. */
export function useMenuPreview(items: MenuItem[]) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<Target | null>(null)
  const item = active && items[active.index]
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clear = () => clearTimeout(timer.current)
  useEffect(() => clear, [])

  const close = () => {
    clear()
    setActive(null)
  }
  const leave = () => {
    clear()
    if (active && !panel.current?.contains(document.activeElement))
      timer.current = setTimeout(close, 200)
  }
  const show = (index: number, button: HTMLButtonElement, focus = false) => {
    clear()
    if (focus) return setActive({ index, button, focus })
    if (active?.button === button || panel.current?.contains(document.activeElement)) return
    timer.current = setTimeout(
      () => {
        if (button.isConnected) setActive({ index, button, focus })
      },
      active ? 100 : 300,
    )
  }
  useLayoutEffect(() => {
    if (!active) return
    const node = panel.current
    // A status refresh can remove or reorder rows. React keys buttons by label
    // and index, so check the actual trigger after the DOM update, before paint.
    const owner = active.button.closest('[data-context-menu]')
    if (!node || !active.button.isConnected || !owner) return close()
    const row = active.button.getBoundingClientRect()
    const menu = owner.getBoundingClientRect()
    // Narrow the preview beside a long translated menu before covering other actions.
    const right = window.innerWidth - menu.right - 12
    const left = menu.left - 12
    const beside = right >= 220 ? right : left
    if (beside >= 220) {
      node.style.maxWidth = `${Math.floor(beside)}px`
      const x = right >= 220 ? menu.right + 4 : menu.left - node.getBoundingClientRect().width - 4
      positionPopup(node, { x, y: row.top })
    } else {
      node.style.maxWidth = ''
      positionPopup(node, { x: 0, y: 0 }, row, 'end')
    }
    if (active.focus && !node.contains(document.activeElement))
      node.querySelector<HTMLElement>('[tabindex]')?.focus({ preventScroll: true })
  }, [active, item])

  return {
    trigger: (index: number) => ({
      'aria-controls': active?.index === index ? id : undefined,
      onFocus: (event: FocusEvent<HTMLButtonElement>) => show(index, event.currentTarget),
      onBlur: (event: FocusEvent<HTMLButtonElement>) => {
        if (!panel.current?.contains(event.relatedTarget)) close()
      },
      onMouseLeave: leave,
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key !== 'ArrowRight' || isCompositionKey(event.nativeEvent)) return
        event.preventDefault()
        show(index, event.currentTarget, true)
      },
    }),
    hover: (index: number, badge: HTMLElement) => show(index, badge.closest('button')!),
    scrolled: () => {
      if (active) close()
    },
    panel: active && item && item.type !== 'separator' && item.preview && (
      <div
        key={active.index}
        id={id}
        ref={panel}
        role="group"
        aria-label={item.label}
        data-menu-preview
        className="fixed z-10 flex w-[min(360px,calc(100vw-16px))] flex-col overflow-hidden rounded-popup border border-line-soft bg-panel py-1 text-xs text-fg shadow-popup [&>[role=list]]:overscroll-contain"
        onMouseEnter={clear}
        onMouseLeave={leave}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) close()
        }}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (isCompositionKey(event.nativeEvent)) return
          if (event.key === 'ArrowLeft' || event.key === 'Escape') {
            event.preventDefault()
            active.button.focus({ preventScroll: true })
            close()
          }
        }}
      >
        {item.preview.content}
      </div>
    ),
  }
}
