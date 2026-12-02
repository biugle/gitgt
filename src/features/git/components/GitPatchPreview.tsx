import { useEffect, useMemo, useRef, useState } from 'react'
import { patchRows, selectDiffRows, type GitLineSelection } from '../lib/gitLineSelection'
import { budget } from '../lib/memoryBudget'
import { useT } from '../i18n'
import { gitPreviewTooLarge } from '../lib/gitPreview'
import { useSettings } from '../store/settings'
import { ContextMenu } from './ContextMenu'
import { copyText } from '../lib/clipboard'

/** A single bounded diff model and a viewport of DOM rows; no CodeMirror state for history. */
export function GitPatchPreview({
  patch,
  split = false,
  onSelection,
  skipped = false,
  small = true,
  initialScrollTop = 0,
  onScrollPosition,
}: {
  initialScrollTop?: number
  onScrollPosition?: (top: number) => void
  patch: string
  skipped?: boolean
  small?: boolean
  split?: boolean
  onSelection?: (lines: GitLineSelection[]) => void
}) {
  const fontSize = useSettings((s) => s.fontSize),
    rowHeight = Math.max(22, Math.ceil(fontSize * 1.6))
  const t = useT(),
    limitKey = useSettings(
      (s) => `${s.gitDiffPreviewBytes}:${s.gitDiffPreviewLines}:${s.lightweightMode}`,
    )
  const limited = useMemo(
    () =>
      skipped ||
      (small && gitPreviewTooLarge(patch, budget.gitPreviewBytes(), budget.gitPreviewLines())),
    [patch, skipped, small, limitKey],
  )
  const rows = useMemo(() => (limited ? [] : patchRows(patch, budget.diffRows())), [patch, limited])
  const offsets = useMemo(() => {
    const offsets = [0]
    for (const row of rows)
      offsets.push(
        offsets[offsets.length - 1] +
          (!split && row.changed && row.oldText !== null && row.newText !== null
            ? rowHeight * 2
            : rowHeight),
      )
    return offsets
  }, [rows, split, rowHeight])
  const ref = useRef<HTMLDivElement>(null)
  const oldPane = useRef<HTMLDivElement>(null),
    newPane = useRef<HTMLDivElement>(null)
  const scrollRestored = useRef(false)
  useEffect(() => {
    if (!rows.length || scrollRestored.current) return
    const panes = ref.current?.querySelectorAll<HTMLDivElement>('[data-diff-pane]')
    if (!panes?.length) return
    scrollRestored.current = true
    for (const pane of panes) pane.scrollTop = initialScrollTop
    setViewport((current) => ({ ...current, top: panes[0].scrollTop }))
  }, [rows.length, initialScrollTop])
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; text: string } | null>(null)
  const [viewport, setViewport] = useState({ top: 0, height: 400 })
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const anchor = useRef<number | null>(null)
  const copySide = useRef<'old' | 'new'>('new')
  useEffect(() => {
    setSelected(new Set())
    anchor.current = null
    onSelection?.([])
  }, [patch, onSelection])
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observe = new ResizeObserver(() =>
      setViewport((current) => ({ ...current, height: node.clientHeight })),
    )
    observe.observe(node)
    return () => observe.disconnect()
  }, [])
  const choose = (
    index: number,
    gesture: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  ) => {
    const next = selectDiffRows(selected, anchor.current, index, gesture, (row) =>
      Boolean(rows[row] && !rows[row].header),
    )
    anchor.current = next.anchor
    setSelected(next.selected)
    onSelection?.(
      [...next.selected]
        .filter((index) => rows[index].changed)
        .sort((a, b) => a - b)
        .map((index) => ({ oldLine: rows[index].oldLine, newLine: rows[index].newLine })),
    )
  }
  const at = (y: number) => {
    let lo = 0,
      hi = rows.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (offsets[mid] < y) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const start = Math.max(0, at(viewport.top) - 12)
  const end = Math.min(rows.length, at(viewport.top + viewport.height) + 12)
  const selectionText = () => {
    const selection = window.getSelection()
    if (
      selection &&
      !selection.isCollapsed &&
      selection.rangeCount &&
      ref.current?.contains(selection.anchorNode) &&
      ref.current?.contains(selection.focusNode)
    ) {
      const fragment = selection.getRangeAt(0).cloneContents()
      fragment
        .querySelectorAll('.diff-line-no, [data-diff-header]')
        .forEach((node) => node.remove())
      const pieces = [...fragment.querySelectorAll('[data-diff-text]')].map(
        (node) => node.textContent ?? '',
      )
      return pieces.length ? pieces.join('\n') : (fragment.textContent ?? '')
    }
    return [...selected]
      .sort((a, b) => a - b)
      .map(
        (index) =>
          (copySide.current === 'old'
            ? (rows[index].oldText ?? rows[index].newText)
            : (rows[index].newText ?? rows[index].oldText)) ?? '',
      )
      .join('\n')
  }
  const cell = (index: number, side: 'old' | 'new', unified = false) => {
    const row = rows[index],
      old = side === 'old',
      text = old ? row.oldText : row.newText,
      line = old ? row.oldLine : row.newLine
    const tone =
      text === null
        ? 'bg-panel-alt/40'
        : row.changed
          ? old
            ? 'bg-danger/10 text-danger'
            : 'bg-success/10 text-success'
          : 'text-fg/90'
    return (
      <div
        className={`diff-cell flex min-w-0 ${tone} ${selected.has(index) ? 'diff-row-selected' : ''}`}
        style={{ minHeight: rowHeight, lineHeight: `${rowHeight}px` }}
      >
        <span className="diff-line-no w-12 shrink-0 select-none pr-2 text-right text-muted/65">
          {line ?? ''}
        </span>
        {unified ? (
          <span className="diff-line-no w-5 shrink-0 select-none">
            {row.changed ? (old ? '−' : '+') : ' '}
          </span>
        ) : null}
        <span
          data-diff-text
          data-diff-side={side}
          className="select-text cursor-text whitespace-pre pr-4"
        >
          {text ?? ''}
        </span>
      </div>
    )
  }
  const content = (side?: 'old' | 'new') => {
    const maxChars = rows.reduce(
      (max, row) =>
        Math.max(
          max,
          (side === 'old'
            ? row.oldText
            : side === 'new'
              ? row.newText
              : (row.newText ?? row.oldText)
          )?.length ?? 0,
        ),
      0,
    )
    return (
      <div
        className="min-w-full"
        style={{
          height: offsets[rows.length],
          position: 'relative',
          width: Math.ceil(maxChars * fontSize * 0.68 + 110),
        }}
      >
        <div style={{ position: 'absolute', top: offsets[start], left: 0, right: 0 }}>
          {rows.slice(start, end).map((row, local) => {
            const index = start + local
            return (
              <div
                key={index}
                role="row"
                aria-selected={selected.has(index)}
                tabIndex={row.header ? undefined : 0}
                onMouseDown={(event) => {
                  if (event.button !== 0) return
                  pointer.current = { x: event.clientX, y: event.clientY }
                  if (event.ctrlKey || event.metaKey || event.shiftKey) event.preventDefault()
                }}
                onClick={(event) => {
                  const target =
                    event.target instanceof Element
                      ? event.target.closest<HTMLElement>('[data-diff-text]')
                      : null
                  copySide.current = target?.dataset.diffSide === 'old' ? 'old' : (side ?? 'new')
                  const moved =
                    pointer.current &&
                    Math.hypot(
                      event.clientX - pointer.current.x,
                      event.clientY - pointer.current.y,
                    ) > 4
                  pointer.current = null
                  const selection = window.getSelection()
                  if (
                    moved ||
                    (selection &&
                      !selection.isCollapsed &&
                      !(event.ctrlKey || event.metaKey || event.shiftKey))
                  )
                    return
                  choose(index, event)
                  if (event.ctrlKey || event.metaKey || event.shiftKey)
                    event.currentTarget.focus({ preventScroll: true })
                }}
                onContextMenu={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  copySide.current =
                    side ??
                    (event.target instanceof Element &&
                    event.target.closest<HTMLElement>('[data-diff-text]')?.dataset.diffSide ===
                      'old'
                      ? 'old'
                      : 'new')
                  const text =
                    selectionText() ||
                    (copySide.current === 'old' ? row.oldText : row.newText) ||
                    ''
                  setMenu({ x: event.clientX, y: event.clientY, text })
                }}
                onKeyDown={(event) => {
                  if (event.key === ' ' || event.key === 'Enter') {
                    event.preventDefault()
                    choose(index, event)
                  }
                }}
              >
                {row.header ? (
                  <span
                    data-diff-header
                    className="block select-none bg-panel-alt/60 px-3 text-muted"
                    style={{ height: rowHeight, lineHeight: `${rowHeight}px` }}
                  >
                    {row.header}
                  </span>
                ) : side ? (
                  cell(index, side)
                ) : (
                  <>
                    {row.changed && row.oldText !== null ? cell(index, 'old', true) : null}
                    {row.newText !== null ? cell(index, 'new', true) : null}
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>
    )
  }
  const scroll = (node: HTMLDivElement, other?: HTMLDivElement | null) => {
    if (other && other.scrollTop !== node.scrollTop) other.scrollTop = node.scrollTop
    onScrollPosition?.(node.scrollTop)
    setViewport((current) =>
      Math.floor(current.top / rowHeight) === Math.floor(node.scrollTop / rowHeight) &&
      current.height === node.clientHeight
        ? current
        : { top: node.scrollTop, height: node.clientHeight },
    )
  }
  if (limited)
    return <div className="min-h-0 flex-1 p-4 text-xs text-muted">{t('diff.previewTooLarge')}</div>
  return (
    <div
      ref={ref}
      className="diff-selectable flex min-h-0 min-w-0 flex-1 overflow-hidden font-mono"
      style={{ fontSize }}
      onCopy={(event) => {
        const text = selectionText()
        if (text || selected.size) {
          event.clipboardData.setData('text/plain', text)
          event.preventDefault()
        }
      }}
    >
      {split ? (
        <>
          <div
            ref={oldPane}
            data-diff-pane="old"
            className="min-h-0 min-w-0 flex-1 overflow-auto"
            onScroll={(e) => scroll(e.currentTarget, newPane.current)}
          >
            {content('old')}
          </div>
          <div className="w-px shrink-0 bg-line" />
          <div
            ref={newPane}
            data-diff-pane="new"
            className="min-h-0 min-w-0 flex-1 overflow-auto"
            onScroll={(e) => scroll(e.currentTarget, oldPane.current)}
          >
            {content('new')}
          </div>
        </>
      ) : (
        <div
          data-diff-pane="unified"
          className="min-h-0 min-w-0 flex-1 overflow-auto"
          onScroll={(e) => scroll(e.currentTarget)}
        >
          {content()}
        </div>
      )}
      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              label: t('diff.copy'),
              disabled: !menu.text,
              onClick: () => void copyText(menu.text),
            },
          ]}
        />
      ) : null}
    </div>
  )
}
