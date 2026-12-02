import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export function virtualRange(
  count: number,
  top: number,
  height: number,
  rowHeight: number,
  overscan = 5,
) {
  const visible = Math.max(1, Math.ceil(height / rowHeight))
  const start = Math.min(
    Math.max(0, count - visible),
    Math.max(0, Math.floor(top / rowHeight) - overscan),
  )
  return { start, end: Math.min(count, start + visible + overscan * 2) }
}
/** Fixed-height transient lists retain data, not an offscreen DOM tree or a scrolling frame loop. */
export function VirtualList({
  count,
  rowHeight,
  maxHeight = 336,
  selectedIndex = -1,
  initialScrollTop,
  onScroll,
  label,
  children,
}: {
  count: number
  rowHeight: number
  maxHeight?: number
  selectedIndex?: number
  initialScrollTop?: number
  onScroll?: (top: number) => void
  label?: string
  children: (index: number) => ReactNode
}) {
  const container = useRef<HTMLDivElement>(null),
    pendingFocus = useRef<number | null>(null)
  const restored = useRef(false),
    firstSelection = useRef(true)
  const [viewport, setViewport] = useState({ top: 0, height: maxHeight })
  const { start, end } = virtualRange(count, viewport.top, viewport.height, rowHeight)
  const update = (node: HTMLDivElement) =>
    setViewport((previous) =>
      Math.floor(previous.top / rowHeight) === Math.floor(node.scrollTop / rowHeight) &&
      previous.height === node.clientHeight
        ? previous
        : { top: node.scrollTop, height: node.clientHeight || maxHeight },
    )
  useEffect(() => {
    const node = container.current
    if (!node) return
    if (typeof ResizeObserver === 'undefined') {
      const resize = () => update(node)
      window.addEventListener('resize', resize)
      return () => window.removeEventListener('resize', resize)
    }
    const observer = new ResizeObserver(() => update(node))
    observer.observe(node)
    return () => observer.disconnect()
  }, [rowHeight, maxHeight])
  useEffect(() => {
    const node = container.current
    if (!node || !count || restored.current || initialScrollTop === undefined) return
    restored.current = true
    node.scrollTop = initialScrollTop
    update(node)
  }, [count, initialScrollTop])
  useEffect(() => {
    const node = container.current
    if (!node || selectedIndex < 0 || selectedIndex >= count) return
    if (firstSelection.current && initialScrollTop !== undefined) {
      firstSelection.current = false
      return
    }
    firstSelection.current = false
    const top = selectedIndex * rowHeight
    if (
      top < node.scrollTop ||
      top + rowHeight > node.scrollTop + (node.clientHeight || maxHeight)
    ) {
      node.scrollTop = Math.max(0, top - (node.clientHeight || maxHeight) / 2)
      update(node)
    }
  }, [selectedIndex, rowHeight])
  useLayoutEffect(() => {
    const index = pendingFocus.current
    if (index === null || index < start || index >= end) return
    container.current
      ?.querySelector<HTMLElement>(
        `[data-virtual-index="${index}"] button, [data-virtual-index="${index}"] [tabindex]`,
      )
      ?.focus({ preventScroll: true })
    pendingFocus.current = null
  }, [start, end])
  return (
    <div
      ref={container}
      role="list"
      aria-label={label}
      className="min-h-0 overflow-auto"
      style={{ height: Math.min(count * rowHeight, maxHeight), maxHeight }}
      onScroll={(event) => {
        update(event.currentTarget)
        onScroll?.(event.currentTarget.scrollTop)
      }}
      onKeyDown={(event) => {
        const item = (event.target as Element).closest<HTMLElement>('[data-virtual-index]')
        if (!item || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
        const current = Number(item.dataset.virtualIndex)
        const next = Math.max(
          0,
          Math.min(
            count - 1,
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? count - 1
                : current + (event.key === 'ArrowDown' ? 1 : -1),
          ),
        )
        event.preventDefault()
        const target = container.current?.querySelector<HTMLElement>(
          `[data-virtual-index="${next}"] button, [data-virtual-index="${next}"] [tabindex]`,
        )
        if (target) target.focus({ preventScroll: true })
        else {
          pendingFocus.current = next
          event.currentTarget.scrollTop = next * rowHeight
          update(event.currentTarget)
        }
      }}
    >
      <div className="relative" style={{ height: count * rowHeight }}>
        <div className="absolute inset-x-0" style={{ top: start * rowHeight }}>
          {Array.from({ length: end - start }, (_, offset) => {
            const index = start + offset
            return (
              <div
                role="listitem"
                aria-setsize={count}
                aria-posinset={index + 1}
                key={index}
                data-virtual-index={index}
                style={{ height: rowHeight }}
              >
                {children(index)}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
