import { isCompositionKey } from '../../../shared/keyboard'
import { createLayoutObserver } from '../../../shared/layout-observer'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'
import { createPortal } from 'react-dom'
import { positionPopup } from '../../../shared/popup'
import { useMenuPreview } from './MenuPreview'

export type MenuItem =
  | {
      type?: 'item'
      label: string
      description?: string
      shortcut?: string
      preview?: { badge: ReactNode; content: ReactNode }
      danger?: boolean
      tone?: 'accent' | 'emphasis' | 'emphasis-light' | 'success' | 'warning' | 'danger' | 'ai'
      disabled?: boolean
      /** Checkable item: state is exposed as an aria-pressed toggle. */
      checked?: boolean
      checkOnly?: boolean
      icon?: IconName
      iconTone?: 'accent' | 'success' | 'warning' | 'danger'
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
  heading?: string
  /** Keep controls above the scrolling list, even when a page is loading. */
  headerActions?: ReactNode
  onClose: () => void
  /** Only this scrolling surface and its ancestors can move the menu anchor. */
  scrollBoundary?: Element
  /** Long reference lists scroll instead of running off the screen */
  maxHeight?: number
  minWidth?: number
  /** Fixed width for picker option lists that must not expand to long labels. */
  width?: number
  anchor?: HTMLElement | null
  align?: 'start' | 'end'
  searchLabel?: string
  pageSize?: number
  /** Keyboard-opened row menus close on horizontal navigation, returning focus to the row. */
  dismissOnHorizontalArrow?: boolean
  focusFirstOnOpen?: boolean
  /** Let the shared tooltip layer detect clipped lines without covering the next preview. */
  tooltipOnOverflowOnly?: boolean
  layer?: number
}

export function ContextMenu({
  x,
  y,
  items,
  heading,
  headerActions,
  onClose,
  scrollBoundary,
  maxHeight,
  minWidth,
  width,
  anchor,
  align = 'start',
  searchLabel,
  pageSize,
  layer = 260,
  dismissOnHorizontalArrow = false,
  focusFirstOnOpen = false,
  tooltipOnOverflowOnly = false,
}: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [search, setSearch] = useState('')
  const [visibleCount, setVisibleCount] = useState(pageSize ?? items.length)
  const previousScroll = useRef(0)
  const pendingFocus = useRef<number | null>(null)
  const query = search.trim().toLocaleLowerCase()
  const matches = searchLabel
    ? items.filter(
        (item) => item.type !== 'separator' && item.label.toLocaleLowerCase().includes(query),
      )
    : items
  const filtered = pageSize ? matches.slice(0, visibleCount) : matches
  useEffect(() => {
    setVisibleCount(pageSize ?? items.length)
    previousScroll.current = 0
    setScrollTop(0)
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [search, pageSize])
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtual = Boolean(
    maxHeight &&
    filtered.length > (pageSize ? 40 : 100) &&
    filtered.every((item) => item.type !== 'separator' && !item.description),
  )
  const first = virtual ? Math.max(0, Math.floor(scrollTop / 28) - 4) : 0
  const last = virtual
    ? Math.min(filtered.length, Math.ceil((scrollTop + (maxHeight ?? 300)) / 28) + 4)
    : filtered.length

  useLayoutEffect(() => {
    const index = pendingFocus.current
    if (index === null) return
    const target = ref.current?.querySelector<HTMLButtonElement>(`[data-menu-index="${index}"]`)
    if (target) {
      target.focus({ preventScroll: true })
      pendingFocus.current = null
    }
  }, [first, last, visibleCount])

  useLayoutEffect(() => {
    if (!focusFirstOnOpen) return
    ref.current
      ?.querySelector<HTMLButtonElement>('[data-menu-index]:not(:disabled)')
      ?.focus({ preventScroll: true })
  }, [focusFirstOnOpen])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const place = () =>
      positionPopup(el, { x, y }, anchor?.getBoundingClientRect(), align, maxHeight)
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : createLayoutObserver(place)
    observer?.observe(el)
    return () => observer?.disconnect()
  }, [x, y, items, search, maxHeight, minWidth, width, anchor, align])

  const preview = useMenuPreview(filtered)
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Node) || anchor?.contains(target)) return
      if (target instanceof Element && target.closest('[data-context-menu]')) return
      if (!ref.current?.contains(target)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (isCompositionKey(event)) return
      if (event.target instanceof Element && event.target.closest('[data-menu-preview]')) return
      if (
        event.key !== 'Escape' &&
        !(dismissOnHorizontalArrow && ['ArrowLeft', 'ArrowRight'].includes(event.key))
      )
        return
      const menus = document.querySelectorAll('[data-context-menu]')
      if (menus.item(menus.length - 1) !== ref.current) return
      // Only the front menu consumes the key, leaving its owning dialog open.
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    const scroll = (event: Event) => {
      if (
        scrollBoundary &&
        event.target instanceof Element &&
        !event.target.contains(scrollBoundary)
      )
        return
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
  }, [onClose, anchor, dismissOnHorizontalArrow, scrollBoundary])

  return createPortal(
    <div
      ref={ref}
      className="fixed flex min-w-0 flex-col max-w-[calc(100vw-16px)] rounded-popup border border-line-soft bg-panel py-1 shadow-popup"
      role="menu"
      aria-label={heading}
      data-context-menu
      style={{
        zIndex: layer,
        left: x,
        top: y,
        width,
        minWidth: Math.min(minWidth ?? 190, Math.max(0, window.innerWidth - 16)),
        maxWidth: Math.max(0, window.innerWidth - 16),
        maxHeight,
        height: searchLabel || headerActions ? maxHeight : undefined,
        overflow: 'hidden',
      }}
      onContextMenu={(e) => {
        if (!(e.target instanceof Element && e.target.closest('input,textarea'))) e.preventDefault()
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (isCompositionKey(event.nativeEvent)) return
        if (event.key === 'Enter') {
          const target = (event.target as HTMLElement).closest<HTMLButtonElement>(
            '[data-menu-index]',
          )
          if (!target || target.disabled) return
          event.preventDefault()
          target.click()
          return
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
        const input = event.target instanceof HTMLInputElement
        if (input && !['ArrowDown', 'ArrowUp'].includes(event.key)) return
        const current = input
          ? -1
          : Number(
              (event.target as HTMLElement)
                .closest('[data-menu-index]')
                ?.getAttribute('data-menu-index') ?? -1,
            )
        const available = filtered.flatMap((item, index) =>
          item.type !== 'separator' && !item.disabled ? [index] : [],
        )
        let index =
          event.key === 'Home'
            ? available[0]
            : event.key === 'End'
              ? available.at(-1)
              : event.key === 'ArrowDown'
                ? available.find((at) => at > current)
                : [...available].reverse().find((at) => at < current)
        if (
          index === undefined &&
          event.key === 'ArrowDown' &&
          pageSize &&
          visibleCount < matches.length
        ) {
          index = matches.findIndex(
            (item, at) => at > current && item.type !== 'separator' && !item.disabled,
          )
          if (index >= 0) setVisibleCount((count) => Math.max(count + pageSize, index! + 1))
        }
        if (index === undefined || index < 0) return
        event.preventDefault()
        pendingFocus.current = index
        const node = scrollRef.current
        const target = ref.current?.querySelector<HTMLButtonElement>(`[data-menu-index="${index}"]`)
        if (target) {
          target.focus({ preventScroll: true })
          pendingFocus.current = null
        } else if (node && virtual) {
          // Mount the destination before focusing it; the focus handler uses the real row bounds.
          const top = index * 28
          node.scrollTop = top
          previousScroll.current = node.scrollTop
          setScrollTop(node.scrollTop)
        }
      }}
    >
      {heading && (
        <div
          className="mx-3 shrink-0 truncate border-b border-line-soft py-1.5 text-xs font-semibold"
          title={tooltipOnOverflowOnly ? undefined : heading}
        >
          {heading}
        </div>
      )}
      {headerActions}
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
        onFocus={(event) => {
          const row = event.target.closest('[data-menu-index]')
          if (!row) return
          const viewport = event.currentTarget
          const bounds = viewport.getBoundingClientRect()
          const item = row.getBoundingClientRect()
          const scale = bounds.height / viewport.offsetHeight || 1
          // Scroll only this menu, including rows with separators or multiline descriptions.
          if (item.top < bounds.top)
            viewport.scrollTop -= Math.ceil((bounds.top - item.top) / scale)
          else if (item.bottom > bounds.bottom)
            viewport.scrollTop += Math.ceil((item.bottom - bounds.bottom) / scale)
        }}
        onScroll={(event) => {
          preview.scrolled()
          const node = event.currentTarget,
            downward = node.scrollTop > previousScroll.current
          previousScroll.current = node.scrollTop
          if (virtual || pageSize) setScrollTop(node.scrollTop)
          if (pageSize && downward && node.scrollTop + node.clientHeight >= node.scrollHeight - 1)
            setVisibleCount((count) => Math.min(matches.length, count + pageSize))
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
              const tone = item.danger ? 'danger' : item.tone
              const toneClasses = {
                ai: 'ai-accent',
                accent: 'text-accent',
                emphasis: 'text-fg-emphasis',
                'emphasis-light': 'text-fg-emphasis-light',
                success: 'text-success',
                warning: 'text-warning',
                danger: 'text-danger',
              }
              const toneClass = toneClasses[tone ?? 'accent']
              const checkToneClass =
                tone && tone !== 'emphasis' && tone !== 'emphasis-light' ? toneClass : 'text-accent'
              const iconToneClass = item.iconTone ? toneClasses[item.iconTone] : ''
              const selectionClass = tone === 'danger' ? 'bg-danger/10' : 'bg-row-selected'
              return (
                <button
                  key={`${item.label}-${i}`}
                  data-menu-index={i}
                  {...(item.preview && preview.trigger(i))}
                  disabled={item.disabled}
                  title={tooltipOnOverflowOnly ? undefined : (item.description ?? item.label)}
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
                  data-menu-tone={tone}
                  className={`mx-1 flex ${item.description ? 'min-h-7 py-1.5' : 'h-7'} w-[calc(100%_-_8px)] items-center justify-between gap-4 rounded-[var(--r-row)] px-2 text-left text-sm transition-colors duration-fast ${
                    item.disabled
                      ? highlighted
                        ? `cursor-not-allowed ${selectionClass} ${tone ? toneClass : 'text-fg'}`
                        : 'cursor-not-allowed text-muted/50'
                      : `cursor-pointer hover:bg-hover focus:bg-hover ${highlighted ? `${selectionClass} ${tone ? toneClass : 'text-fg'}` : tone ? toneClass : 'text-fg'}`
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {item.icon ? (
                      tone === 'ai' ? (
                        <span
                          className="ai-glyph"
                          style={{ width: 14, height: 14 }}
                          aria-hidden="true"
                        />
                      ) : (
                        <Icon name={item.icon} size={14} className={`shrink-0 ${iconToneClass}`} />
                      )
                    ) : null}
                    <span className="min-w-0">
                      <span
                        className="block truncate"
                        title={tooltipOnOverflowOnly ? undefined : item.label}
                      >
                        {item.label}
                      </span>
                      {item.description ? (
                        <span
                          className="git-label-two text-xs text-muted"
                          title={tooltipOnOverflowOnly ? undefined : item.description}
                        >
                          {item.description}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  {item.checked !== undefined ? (
                    <span
                      className={`flex h-3 w-3 shrink-0 items-center justify-center ${checkToneClass}`}
                    >
                      {item.checked ? <Icon name="check" size={11} /> : null}
                    </span>
                  ) : item.preview ? (
                    <span
                      className="flex h-full shrink-0 items-center text-xs"
                      onMouseEnter={(event) => preview.hover(i, event.currentTarget)}
                    >
                      {item.preview.badge}
                    </span>
                  ) : item.shortcut ? (
                    <span className="shrink-0 text-xs text-muted">{item.shortcut}</span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      </div>
      {preview.panel}
    </div>,
    anchor?.closest('dialog[open],[role="dialog"][aria-modal="true"]') ??
      document.activeElement?.closest('dialog[open],[role="dialog"][aria-modal="true"]') ??
      document.body,
  )
}
