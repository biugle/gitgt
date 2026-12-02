import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'
import { createPortal } from 'react-dom'
import { positionPopup } from '../../../shared/popup'

export type MenuItem =
  | {
      type?: 'item'
      label: string
      description?: string
      shortcut?: string
      danger?: boolean
      disabled?: boolean
      /** Checkable item: state is exposed as an aria-pressed toggle. */
      checked?: boolean
      checkOnly?: boolean
      icon?: IconName
      /** Keep the menu mounted after clicking, for checklists that hide several entries in a row. */
      keepOpen?: boolean
      onClick: () => void
      onContextMenu?: (position: { x: number; y: number }) => void
    }
  | { type: 'separator' }

type Props = {
  x: number
  y: number
  items: MenuItem[]
  onClose: () => void
  /** Long lists (agent models) scroll instead of running off the screen */
  maxHeight?: number
  minWidth?: number
  anchor?: HTMLElement | null
  align?: 'start' | 'end'
  searchLabel?: string
}

export function ContextMenu({
  x,
  y,
  items,
  onClose,
  maxHeight,
  minWidth,
  anchor,
  align = 'start',
  searchLabel,
}: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [search, setSearch] = useState('')
  const filtered = searchLabel
    ? items.filter(
        (item) =>
          item.type !== 'separator' &&
          item.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
      )
    : items
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtual = Boolean(
    maxHeight &&
    filtered.length > 100 &&
    filtered.every((item) => item.type !== 'separator' && !item.description),
  )
  const first = virtual ? Math.max(0, Math.floor(scrollTop / 28) - 4) : 0
  const last = virtual
    ? Math.min(filtered.length, Math.ceil((scrollTop + (maxHeight ?? 300)) / 28) + 4)
    : filtered.length

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const place = () =>
      positionPopup(el, { x, y }, anchor?.getBoundingClientRect(), align, maxHeight)
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    observer?.observe(el)
    return () => observer?.disconnect()
  }, [x, y, items, search, maxHeight, minWidth, anchor, align])

  useEffect(() => {
    const topmost = () =>
      document
        .querySelectorAll('[data-context-menu]')
        .item(document.querySelectorAll('[data-context-menu]').length - 1) === ref.current
    const onDown = (e: MouseEvent) => {
      if ((e.target as Element)?.closest?.('[data-context-menu]')) return
      if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !topmost()) return
      // Menus are a layer above the editor and agent. Escape dismisses the menu only; letting the
      // same key reach the focused chat would also cancel a running turn.
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    const scroll = (event: Event) => {
      if (event.target instanceof Element && !event.target.closest('[data-context-menu]')) onClose()
    }
    window.addEventListener('resize', onClose)
    document.addEventListener('scroll', scroll, true)
    // Dialog content stops bubbling; dismiss before its handlers so outside clicks still work.
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('resize', onClose)
      document.removeEventListener('scroll', scroll, true)
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [onClose, anchor])

  return createPortal(
    <div
      ref={ref}
      className="fixed z-[80] flex flex-col min-w-[190px] max-w-[calc(100vw-16px)] rounded-popup border border-line-soft bg-panel py-1 shadow-popup"
      role="menu"
      data-context-menu
      style={{
        left: x,
        top: y,
        minWidth,
        maxHeight,
        height: searchLabel ? maxHeight : undefined,
        overflow: 'hidden',
      }}
      onContextMenu={(e) => {
        if (!(e.target instanceof Element && e.target.closest('input,textarea'))) e.preventDefault()
      }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {searchLabel ? (
        <div className="shrink-0 px-2 pb-1">
          <input
            autoFocus
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={search}
            className="h-7 w-full rounded border border-line bg-bg px-2 text-xs text-fg"
            onChange={(event) => {
              setSearch(event.target.value)
              setScrollTop(0)
              if (scrollRef.current) scrollRef.current.scrollTop = 0
            }}
          />
        </div>
      ) : null}
      <div
        ref={scrollRef}
        className="min-h-0 overflow-y-auto"
        style={{ maxHeight: maxHeight ? maxHeight - (searchLabel ? 36 : 0) : undefined }}
        onScroll={(event) => {
          if (virtual) setScrollTop(event.currentTarget.scrollTop)
        }}
      >
        <div style={virtual ? { height: filtered.length * 28, position: 'relative' } : undefined}>
          <div
            style={
              virtual ? { position: 'absolute', top: first * 28, left: 0, right: 0 } : undefined
            }
          >
            {filtered.slice(first, last).map((item, local) => {
              const i = first + local
              if (item.type === 'separator') {
                return <div key={`sep-${i}`} className="mx-2 my-1 h-px bg-line-soft" />
              }
              const highlighted = Boolean(item.checked && !item.checkOnly)
              return (
                <button
                  key={`${item.label}-${i}`}
                  disabled={item.disabled}
                  title={item.description ?? item.label}
                  onClick={() => {
                    if (item.disabled) return
                    if (!item.keepOpen) onClose()
                    item.onClick()
                  }}
                  aria-pressed={item.checked}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    item.onContextMenu?.({ x: event.clientX, y: event.clientY })
                  }}
                  className={`mx-1 flex ${item.description ? 'min-h-7 py-1.5' : 'h-7'} w-[calc(100%_-_8px)] items-center justify-between gap-4 rounded-[var(--r-row)] px-2 text-left text-sm transition-colors duration-fast ${
                    item.disabled
                      ? highlighted
                        ? item.danger
                          ? 'cursor-default bg-danger/10 text-danger'
                          : 'cursor-default bg-row-selected text-fg'
                        : 'cursor-not-allowed text-muted/50'
                      : `hover:bg-hover ${highlighted ? (item.danger ? 'bg-danger/10 text-danger' : 'bg-row-selected text-fg') : item.danger ? 'text-danger' : 'text-fg'}`
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {item.icon ? <Icon name={item.icon} size={14} className="shrink-0" /> : null}
                    <span className="min-w-0">
                      <span className="block truncate" title={item.label}>
                        {item.label}
                      </span>
                      {item.description ? (
                        <span className="git-label-two text-xs text-muted" title={item.description}>
                          {item.description}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  {item.checked !== undefined ? (
                    <span
                      className={`flex h-3 w-3 shrink-0 items-center justify-center ${item.danger ? 'text-danger' : 'text-accent'}`}
                    >
                      {item.checked ? <Icon name="check" size={11} /> : null}
                    </span>
                  ) : item.shortcut ? (
                    <span className="shrink-0 text-xs text-muted/70">{item.shortcut}</span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>,
    anchor?.closest('dialog[open],[role="dialog"][aria-modal="true"]') ??
      document.activeElement?.closest('dialog[open],[role="dialog"][aria-modal="true"]') ??
      document.body,
  )
}
