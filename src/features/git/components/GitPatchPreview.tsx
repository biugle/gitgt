import { previewMenuItems, type PreviewMenuActions } from '../lib/previewMenu'
import { createLayoutObserver } from '../../../shared/layout-observer'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  hunkSelection,
  patchRows,
  patchHunkIndex,
  selectDiffRows,
  type GitLineSelection,
  type PatchRow,
} from '../lib/gitLineSelection'
import { budget } from '../lib/memoryBudget'
import { useT } from '../i18n'
import { gitPreviewTooLarge } from '../lib/gitPreview'
import { useSettings } from '../store/settings'
import { ContextMenu } from './ContextMenu'
import { settingsButton } from './SettingsControls'
import { copyText } from '../lib/clipboard'
import { editedRange, flowChange, flowFrame, flowGeometry, lowerBound } from '../lib/flowDiff'
import { wordDiff } from '../lib/wordDiff'
import type { Language } from '../lib/syntax'
import { usePatchHighlight } from './usePatchHighlight'

function changedSelection(rows: readonly PatchRow[], selected: ReadonlySet<number>) {
  return [...selected]
    .filter((index) => rows[index]?.changed)
    .sort((a, b) => a - b)
    .map((index) => ({ oldLine: rows[index].oldLine, newLine: rows[index].newLine }))
}

/** Put one guide in the visible part of each empty run, even midway through a long deletion. */
function splitGuides(
  rows: readonly PatchRow[],
  offsets: readonly number[],
  top: number,
  height: number,
) {
  const guides: { change: 'add' | 'delete'; top: number }[] = []
  const bottom = top + height
  let index = Math.max(0, lowerBound(offsets, top) - 1)
  while (index < rows.length && offsets[index] < bottom) {
    const first = index++
    const change = flowChange(rows[first])
    if (change !== 'add' && change !== 'delete') continue
    while (index < rows.length && offsets[index] < bottom && flowChange(rows[index]) === change)
      index++
    const start = Math.max(top, offsets[first])
    const end = Math.min(bottom, offsets[index])
    if (start < end) guides.push({ change, top: Math.floor((start + end) / 2) })
  }
  return guides
}

/** A single bounded diff model and a viewport of DOM rows; no CodeMirror state for history. */
export function GitPatchPreview({
  patch,
  flow = false,
  word = false,
  split = flow,
  stacked = false,
  highlightPath,
  manualLanguages,
  onSelection: reportSelection,
  skipped = false,
  small = true,
  initialScrollTop = 0,
  onScrollPosition,
  hunkActions: actions,
  ignoreWhitespace = false,
  onShowWhitespace,
  locateLine,
  onLocated,
  aiExplain,
  onLineHistory,
  onFileHistory,
}: PreviewMenuActions & {
  initialScrollTop?: number
  onScrollPosition?: (top: number) => void
  patch: string
  skipped?: boolean
  small?: boolean
  split?: boolean
  stacked?: boolean
  flow?: boolean
  word?: boolean
  highlightPath?: string
  manualLanguages?: (Language | undefined)[]
  onSelection?: (lines: GitLineSelection[]) => void
  /** Filter already-fetched patches when the source cannot request git -w. */
  ignoreWhitespace?: boolean
  onShowWhitespace?: () => void
  locateLine?: number
  onLocated?: () => void
  hunkActions?: {
    staged: boolean
    disabled: boolean
    apply: (action: 'stage' | 'unstage' | 'discard', lines: GitLineSelection[]) => void
  }
}) {
  // A whitespace-filtered hunk is a reading aid, never a valid partial patch.
  const filtered = ignoreWhitespace || !!onShowWhitespace
  const hunkActions = filtered ? undefined : actions
  const onSelection = filtered ? undefined : reportSelection
  const hunkButton = `${settingsButton.replace('h-7', 'h-6').replace('px-3', 'px-2').replace('text-sm', 'text-xs')}`
  const fontSize = useSettings((s) => s.fontSize),
    rowHeight = Math.max(22, Math.ceil(fontSize * 1.6)),
    hunkHeight = Math.max(28, rowHeight)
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
  const rows = useMemo(
    () => (limited ? [] : patchRows(patch, budget.diffRows(), ignoreWhitespace)),
    [patch, limited, ignoreWhitespace, limitKey],
  )
  const highlight = usePatchHighlight(rows, highlightPath, manualLanguages)
  const stackedSplit = split && !flow && stacked
  const [viewport, setViewport] = useState({
    top: 0,
    height: 400,
    width: 0,
    newWidth: 0,
    heightDelta: 0,
  })
  const geometry = useMemo(
    () => (flow ? flowGeometry(rows, viewport.height, rowHeight, hunkHeight) : null),
    [flow, rows, viewport.height, rowHeight, hunkHeight],
  )
  const frame = geometry && flowFrame(geometry, viewport.top, viewport.height)
  const filteredEmpty = filtered && !rows.length
  const offsets = useMemo(() => {
    if (geometry) return geometry.track
    const offsets = [0]
    for (const row of rows)
      offsets.push(
        offsets[offsets.length - 1] +
          (row.header
            ? hunkHeight
            : !split && row.changed && row.oldText !== null && row.newText !== null
              ? rowHeight * 2
              : rowHeight),
      )
    return offsets
  }, [geometry, rows, split, rowHeight, hunkHeight])
  const ref = useRef<HTMLDivElement>(null)
  const flowTrack = useRef<HTMLDivElement>(null)
  const oldPane = useRef<HTMLDivElement>(null),
    newPane = useRef<HTMLDivElement>(null)
  const layout = flow ? 'flow' : split ? 'split' : 'unified'
  const scrollRestored = useRef<string | null>(null)
  useEffect(() => {
    if (!rows.length || scrollRestored.current === layout) return
    const panes = ref.current?.querySelectorAll<HTMLDivElement>('[data-diff-pane]')
    if (!panes?.length) return
    const position = scrollRestored.current ? viewport.top : initialScrollTop
    scrollRestored.current = layout
    for (const pane of panes) pane.scrollTop = position
    setViewport((current) => ({ ...current, top: panes[0].scrollTop }))
  }, [rows.length, initialScrollTop, layout])
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<{
    x: number
    y: number
    text: string
    side: 'old' | 'new'
    line: number | null
    content: string
  } | null>(null)
  useEffect(() => {
    if (!locateLine || !rows.length) return
    const index = rows.findIndex((row) => row.newLine === locateLine || row.oldLine === locateLine)
    if (index >= 0) {
      const panes = ref.current?.querySelectorAll<HTMLDivElement>('[data-diff-pane]')
      if (panes?.length) {
        const top = flow ? offsets[index] : Math.max(0, offsets[index] - rowHeight * 2)
        for (const pane of panes) pane.scrollTop = top
        setViewport((current) => ({ ...current, top }))
      }
    }
    onLocated?.()
  }, [locateLine, rows, offsets, rowHeight, onLocated, flow])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const selectedLines = useMemo(() => changedSelection(rows, selected), [rows, selected])
  const anchor = useRef<number | null>(null)
  const selectedHunk = anchor.current === null ? -1 : patchHunkIndex(rows, anchor.current)
  const copySide = useRef<'old' | 'new'>('new')
  useEffect(() => {
    setSelected(new Set())
    setMenu(null)
    anchor.current = null
    onSelection?.([])
  }, [patch, ignoreWhitespace, onSelection])
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const before = oldPane.current,
      after = newPane.current
    const measure = () => {
      // Measure the actual panes, including native scrollbars, after rotating the
      // split. Their parent can stay the same size throughout the layout change.
      const width = before?.clientWidth ?? node.clientWidth
      const newWidth = after?.clientWidth ?? width
      const height =
        before && after ? Math.min(before.clientHeight, after.clientHeight) : node.clientHeight
      if (!height) return
      const heightDelta = before && after && !flow ? before.clientHeight - after.clientHeight : 0
      setViewport((current) =>
        current.height === height &&
        current.width === width &&
        current.newWidth === newWidth &&
        current.heightDelta === heightDelta
          ? current
          : { ...current, height, width, newWidth, heightDelta },
      )
    }
    measure()
    const observe = createLayoutObserver(measure)
    observe.observe(node)
    if (before) observe.observe(before)
    if (after) observe.observe(after)
    return () => observe.disconnect()
  }, [layout, stackedSplit, flow, filteredEmpty, limited])
  const anchorSide = useRef(copySide.current)
  const choose = (
    index: number,
    gesture: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  ) => {
    const sameHunk = anchor.current !== null && patchHunkIndex(rows, index) === selectedHunk
    const next = selectDiffRows(
      sameHunk ? selected : new Set(),
      sameHunk ? anchor.current : null,
      index,
      gesture,
      (row) => {
        const item = rows[row]
        if (!item || item.header) return false
        // Range selection in a compact column must not stage invisible opposite-side edits.
        if (!flow || !gesture.shiftKey || anchorSide.current !== copySide.current) return true
        return (copySide.current === 'old' ? item.oldText : item.newText) !== null
      },
    )
    if (!gesture.shiftKey || !sameHunk) anchorSide.current = copySide.current
    anchor.current = next.anchor
    setSelected(next.selected)
    onSelection?.(changedSelection(rows, next.selected))
  }
  const start = Math.max(0, lowerBound(offsets, viewport.top) - 12)
  const end = Math.min(rows.length, lowerBound(offsets, viewport.top + viewport.height) + 12)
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
  const widths = useMemo(() => {
    let old = 0,
      next = 0
    for (const row of rows) {
      old = Math.max(old, row.oldText?.length ?? 0)
      next = Math.max(next, row.newText?.length ?? 0)
    }
    return { old, new: next, unified: Math.max(old, next) }
  }, [rows])
  const guides = useMemo(
    () => (split && !flow ? splitGuides(rows, offsets, viewport.top, viewport.height) : []),
    [split, flow, rows, offsets, viewport.top, viewport.height],
  )
  const content = (side?: 'old' | 'new') => {
    const column = frame && side ? frame[side] : null
    const missingChange = side === 'old' ? 'add' : 'delete'
    const maxChars = widths[side ?? 'unified']
    const headerWidth = side === 'new' ? viewport.newWidth : viewport.width
    // A scrollbar on only one side must not prevent the final line on that side
    // from scrolling fully into view when the opposite pane mirrors its position.
    const extraHeight = side
      ? Math.max(0, side === 'new' ? -viewport.heightDelta : viewport.heightDelta)
      : 0
    const indices =
      column?.indices ?? Array.from({ length: end - start }, (_, index) => index + start)
    const top = column ? (column.offsets[indices[0]] ?? 0) - column.top : offsets[start]
    return (
      <div
        className="min-w-full"
        style={{
          height: column ? '100%' : offsets[rows.length] + extraHeight,
          overflowY: column ? 'clip' : undefined,
          position: 'relative',
          width: Math.ceil(maxChars * fontSize * 0.68 + 110),
        }}
      >
        {side && guides.length > 0 && (
          <div
            aria-hidden="true"
            className="git-split-guides"
            style={{ width: headerWidth || '100%' }}
          >
            {guides.map(
              (guide, slot) =>
                guide.change === missingChange && (
                  <span
                    key={slot}
                    className="git-diff-guide"
                    data-change={guide.change}
                    style={{ top: guide.top }}
                  />
                ),
            )}
          </div>
        )}
        <div
          className={column ? 'min-w-full w-max' : undefined}
          style={{ position: 'absolute', top, left: 0, right: 0 }}
        >
          {indices.map((index) => {
            const row = rows[index]
            const reveal =
              column &&
              (column.offsets[index] < column.top ||
                column.offsets[index + 1] > column.top + viewport.height)
                ? () => {
                    if (flowTrack.current) flowTrack.current.scrollTop = offsets[index]
                  }
                : undefined
            if (row.hunk) {
              const hunk = row.hunk
              const old = side === 'old' || (!side && !hunk.newCount)
              const first = old ? hunk.oldStart : hunk.newStart
              const count = old ? hunk.oldCount : hunk.newCount
              const range =
                count > 1 ? `${first}–${first + count - 1}` : count ? String(first) : '—'
              const actions = hunkActions && side !== 'old' ? hunkActions : undefined
              const lineMode = selectedLines.length > 0 && selectedHunk === index
              const lines = actions ? (lineMode ? selectedLines : hunkSelection(rows, index)) : []
              const stageLabel = t(
                actions?.staged
                  ? lineMode
                    ? 'git.unstageLines'
                    : 'git.unstageHunk'
                  : lineMode
                    ? 'git.stageLines'
                    : 'git.stageHunk',
              )
              const discardLabel = t(lineMode ? 'git.discardLines' : 'git.discardHunk')
              return (
                <div
                  key={index}
                  role="row"
                  onFocus={reveal}
                  data-diff-header
                  className="git-diff-hunk flex select-none items-center gap-2 border-y border-line-soft bg-panel-alt px-3 font-sans text-xs text-muted"
                  style={{
                    height: hunkHeight,
                    width: headerWidth || '100%',
                  }}
                  title={row.header}
                >
                  <span
                    className="min-w-0 flex-1 truncate"
                    title={t('diff.hunk', { index: hunk.index, range })}
                  >
                    {t('diff.hunk', { index: hunk.index, range })}
                  </span>
                  {actions ? (
                    <>
                      <button
                        type="button"
                        className={`${hunkButton} text-fg-emphasis`}
                        title={stageLabel}
                        disabled={actions.disabled || !lines.length}
                        onClick={() => actions.apply(actions.staged ? 'unstage' : 'stage', lines)}
                      >
                        <span className="min-w-0 truncate">{stageLabel}</span>
                      </button>
                      {!actions.staged ? (
                        <button
                          type="button"
                          className={`${hunkButton} text-danger`}
                          title={discardLabel}
                          disabled={actions.disabled || !lines.length}
                          onClick={() => actions.apply('discard', lines)}
                        >
                          <span className="min-w-0 truncate">{discardLabel}</span>
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              )
            }
            return (
              <div
                key={index}
                role="row"
                onFocus={reveal}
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
                    event.target.closest<HTMLElement>('[data-cell-side]')?.dataset.cellSide ===
                      'old'
                      ? 'old'
                      : 'new')
                  const text =
                    selectionText() ||
                    (copySide.current === 'old' ? row.oldText : row.newText) ||
                    ''
                  const old = copySide.current === 'old'
                  setMenu({
                    x: event.clientX,
                    y: event.clientY,
                    text,
                    side: copySide.current,
                    line: old ? row.oldLine : row.newLine,
                    content: (old ? row.oldText : row.newText) ?? '',
                  })
                }}
                onKeyDown={(event) => {
                  if (event.key === ' ' || event.key === 'Enter') {
                    event.preventDefault()
                    if (side) copySide.current = side
                    choose(index, event)
                  }
                }}
              >
                <PatchCells
                  row={row}
                  index={index}
                  side={side}
                  selected={selected.has(index)}
                  flow={flow}
                  word={word}
                  rowHeight={rowHeight}
                  highlight={highlight}
                />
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
    const top = node.scrollTop
    setViewport((current) => {
      // Split guides track partial rows at viewport edges. Unified rows can move in whole steps.
      if (split || flow) return current.top === top ? current : { ...current, top }
      return Math.floor(current.top / rowHeight) === Math.floor(top / rowHeight)
        ? current
        : { ...current, top }
    })
  }
  if (limited)
    return <div className="min-h-0 flex-1 p-4 text-xs text-muted">{t('diff.previewTooLarge')}</div>
  if (filteredEmpty)
    return (
      <div
        role="status"
        className="m-auto flex flex-wrap items-center justify-center gap-2 p-4 text-xs text-muted"
      >
        {t('忽略空白后没有文本差异')}
        {onShowWhitespace && (
          <button type="button" className="text-accent hover:underline" onClick={onShowWhitespace}>
            {t('显示全部差异')}
          </button>
        )}
      </div>
    )
  return (
    <div
      ref={ref}
      className={`diff-selectable flex min-h-0 min-w-0 flex-1 overflow-hidden font-mono ${stackedSplit ? 'flex-col' : ''}`}
      style={{ fontSize }}
      onCopy={(event) => {
        const text = selectionText()
        if (text || selected.size) {
          event.clipboardData.setData('text/plain', text)
          event.preventDefault()
        }
      }}
    >
      {frame ? (
        <div
          ref={flowTrack}
          data-diff-pane="flow"
          className="git-flow-diff min-w-0 flex-1 overflow-y-auto"
          onScroll={(e) => scroll(e.currentTarget)}
        >
          <div className="sticky top-0 flex h-full">
            {(['old', 'new'] as const).map((side) => (
              <div
                key={side}
                className={`relative h-full min-w-0 flex-1 ${side === 'new' ? 'order-last' : ''}`}
              >
                <div
                  ref={side === 'old' ? oldPane : newPane}
                  data-flow-side={side}
                  className="h-full overflow-x-auto overflow-y-hidden"
                >
                  {content(side)}
                </div>
                {frame[side].guides.map(({ start, change, top }) => (
                  <span
                    key={start}
                    aria-hidden="true"
                    className="git-diff-guide"
                    data-guide-side={side}
                    data-change={change}
                    style={{ top }}
                  />
                ))}
              </div>
            ))}
            <svg
              aria-hidden="true"
              className="git-flow-ribbons pointer-events-none shrink-0 select-none"
              width="6%"
              height={viewport.height}
              viewBox={`0 0 100 ${Math.max(1, viewport.height)}`}
              preserveAspectRatio="none"
            >
              {frame.ribbons.map(({ start, change, path }) => (
                <path key={start} data-change={change} d={path} />
              ))}
            </svg>
          </div>
          <div aria-hidden="true" style={{ height: offsets[rows.length] }} />
        </div>
      ) : split ? (
        <>
          <div
            ref={oldPane}
            data-diff-pane="old"
            className="min-h-0 min-w-0 flex-1 overflow-auto"
            onScroll={(e) => scroll(e.currentTarget, newPane.current)}
          >
            {content('old')}
          </div>
          <div className={`shrink-0 bg-line ${stackedSplit ? 'h-px' : 'w-px'}`} />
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
          data-diff-pane={word ? 'word' : 'unified'}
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
            ...previewMenuItems(
              { aiExplain, onLineHistory, onFileHistory },
              menu.side,
              menu.line,
              menu.content,
              menu.text,
            ),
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

// Scrolling a flow column moves the parent on every pixel. Only construct and
// reconcile spans for newly visible cells or cells whose state actually changed.
const PatchCells = memo(function PatchCells({
  index,
  row,
  side: column,
  selected,
  word,
  flow,
  rowHeight,
  highlight,
}: {
  index: number
  row: PatchRow
  side?: 'old' | 'new'
  selected: boolean
  word: boolean
  flow: boolean
  rowHeight: number
  highlight: ReturnType<typeof usePatchHighlight>
}) {
  const edits =
    word && row.changed && row.oldText !== null && row.newText !== null
      ? wordDiff(row.oldText, row.newText)
      : undefined
  function cell(side: 'old' | 'new') {
    const old = side === 'old',
      text = old ? row.oldText : row.newText,
      line = old ? row.oldLine : row.newLine
    const tone = flow
      ? 'text-fg'
      : text === null
        ? 'bg-panel-alt/40'
        : row.changed
          ? old
            ? 'bg-danger/10 text-danger'
            : 'bg-success/10 text-success'
          : 'text-fg/90'
    return (
      <div
        data-cell-side={side}
        data-change={flow ? flowChange(row) : undefined}
        className={`diff-cell flex min-w-0 ${tone} ${selected ? 'diff-row-selected' : ''}`}
        style={{ minHeight: rowHeight, lineHeight: `${rowHeight}px` }}
      >
        <span
          data-side={flow ? side : undefined}
          className={`diff-line-no shrink-0 select-none text-right ${flow ? 'text-muted' : 'w-12 pr-2 text-muted/65'}`}
        >
          {line ?? ''}
        </span>
        {!column ? (
          <span className="diff-line-no w-5 shrink-0 select-none">
            {row.changed ? (old ? '−' : '+') : ' '}
          </span>
        ) : null}
        <span
          data-diff-text
          data-diff-side={side}
          className="select-text cursor-text whitespace-pre pr-4"
        >
          {text !== null &&
            highlight(index, side, text, flow ? editedRange(row, side) : edits?.[side])}
        </span>
      </div>
    )
  }
  if (column) return cell(column)
  return (
    <>
      {row.changed && row.oldText !== null ? cell('old') : null}
      {row.newText !== null ? cell('new') : null}
    </>
  )
})
