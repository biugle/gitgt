import { createLayoutObserver } from '../../../shared/layout-observer'
import { useEffect, useMemo, useRef, useState } from 'react'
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

function changedSelection(rows: readonly PatchRow[], selected: ReadonlySet<number>) {
  return [...selected]
    .filter((index) => rows[index]?.changed)
    .sort((a, b) => a - b)
    .map((index) => ({ oldLine: rows[index].oldLine, newLine: rows[index].newLine }))
}

/** A single bounded diff model and a viewport of DOM rows; no CodeMirror state for history. */
export function GitPatchPreview({
  patch,
  split = false,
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
}: {
  initialScrollTop?: number
  onScrollPosition?: (top: number) => void
  patch: string
  skipped?: boolean
  small?: boolean
  split?: boolean
  onSelection?: (lines: GitLineSelection[]) => void
  /** Filter already-fetched patches when the source cannot request git -w. */
  ignoreWhitespace?: boolean
  onShowWhitespace?: () => void
  locateLine?: number
  onLocated?: () => void
  aiExplain?: { label: string; run: (selection: string) => void }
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
  const filteredEmpty = filtered && !rows.length
  const offsets = useMemo(() => {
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
  }, [rows, split, rowHeight, hunkHeight])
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
  const [viewport, setViewport] = useState({ top: 0, height: 400, width: 0 })
  useEffect(() => {
    if (!locateLine || !rows.length) return
    const index = rows.findIndex((row) => row.newLine === locateLine || row.oldLine === locateLine)
    if (index >= 0) {
      const panes = ref.current?.querySelectorAll<HTMLDivElement>('[data-diff-pane]')
      if (panes?.length) {
        const top = Math.max(0, offsets[index] - rowHeight * 2)
        for (const pane of panes) pane.scrollTop = top
        setViewport((current) => ({ ...current, top }))
      }
    }
    onLocated?.()
  }, [locateLine, rows, offsets, rowHeight, onLocated])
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
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observe = createLayoutObserver(() =>
      setViewport((current) =>
        current.height === node.clientHeight && current.width === node.clientWidth
          ? current
          : { ...current, height: node.clientHeight, width: node.clientWidth },
      ),
    )
    observe.observe(node)
    return () => observe.disconnect()
  }, [filteredEmpty, limited])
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
      (row) => Boolean(rows[row] && !rows[row].header),
    )
    anchor.current = next.anchor
    setSelected(next.selected)
    onSelection?.(changedSelection(rows, next.selected))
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
                  data-diff-header
                  className="git-diff-hunk flex select-none items-center gap-2 border-y border-line-soft bg-panel-alt px-3 font-sans text-xs text-muted"
                  style={{
                    height: hunkHeight,
                    width: viewport.width
                      ? Math.floor(split ? (viewport.width - 1) / 2 : viewport.width)
                      : '100%',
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
                {side ? (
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
        : { ...current, top: node.scrollTop, height: node.clientHeight },
    )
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
            ...(aiExplain
              ? [
                  {
                    label: aiExplain.label,
                    tone: 'ai' as const,
                    icon: 'sparkle' as const,
                    disabled: !menu.text,
                    onClick: () => aiExplain.run(menu.text),
                  },
                ]
              : []),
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
