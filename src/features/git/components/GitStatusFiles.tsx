import { trackInternalDrag } from '../../../internal-file-drag'
import type { FileViewMode } from '../../../shared/repository-views'
import { GitFileGroup, useGroupNavigation } from './GitFileGroup'
import { GitFileGroupActions } from './GitFileBatchMenu'
import { sameFiles } from '../lib/gitStatusEqual'
import { useGitFileViewport } from '../lib/useGitFileViewport'
import { editWorktreeFile } from '../lib/worktreeEditor'
import { useSettings } from '../store/settings'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GitFile } from '../lib/ipc'
import {
  type GitFileRow,
  gitFileRows,
  revealFileParents,
  gitFileRowKey,
  gitFileRowPadding,
  gitFileTreeMinWidth,
} from '../lib/gitGraphFiles'
import { useLocale, useT } from '../i18n'
import { Icon } from './Icon'
import { FileIcon, FileStatusMark, fileStatusClass } from './FileIcon'
import { Checkbox } from './Checkbox'

export function GitStatusFiles({
  root,
  files,
  reveal,
  mode = 'list',
  selected,
  conflicts,
  readyConflicts,
  staged,
  disabled,
  pendingIndex = false,
  onSelect,
  onToggle,
  onTransfer,
  onSelectAll,
  onMenu,
  initialScrollTop = 0,
  onScrollPosition,
}: {
  root: string
  initialScrollTop?: number
  onScrollPosition?: (top: number) => void
  files: GitFile[]
  reveal?: string
  mode?: FileViewMode
  selected: Set<string>
  conflicts: Set<string>
  readyConflicts?: Set<string>
  staged: boolean
  disabled: boolean
  pendingIndex?: boolean
  onSelect: (
    file: GitFile,
    event: Pick<React.MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>,
    visiblePaths?: string[],
  ) => void
  onToggle: (file: GitFile) => void
  onTransfer: (batch: GitFile[]) => void
  onSelectAll: (files: GitFile[]) => void
  onMenu: (file: GitFile, x: number, y: number, anchor?: HTMLElement) => void
}) {
  const locale = useLocale()
  const t = useT(),
    [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const stopDrag = useRef<(() => void) | undefined>(undefined)
  const dragged = useRef(false)
  const latest = useRef(files)
  useLayoutEffect(() => {
    // A background status read can return the same rows in a new array.
    if (stopDrag.current && !sameFiles(latest.current, files)) stopDrag.current()
    latest.current = files
  }, [files])
  useLayoutEffect(() => () => stopDrag.current?.(), [root, mode, disabled, pendingIndex, staged])
  function dragFile(event: React.PointerEvent<HTMLElement>, file?: GitFile) {
    if (!event.isPrimary || event.button !== 0) return
    dragged.current = false
    stopDrag.current?.()
    if (!file || (event.target as Element).closest('button,input')) return
    const source = event.currentTarget
    const destination = source
      .closest('.git-file-sections')
      ?.querySelector(staged ? '[data-unstaged]' : '[data-staged]')
    if (!destination) return
    let batch: GitFile[]
    const down = event.nativeEvent
    source.setPointerCapture?.(down.pointerId)
    stopDrag.current = trackInternalDrag(
      down,
      source,
      () => {
        batch = selected.has(file.path)
          ? files.filter((f) => selected.has(f.path) && !conflicts.has(f.path))
          : [file]
        dragged.current = true
        return batch.length
      },
      (over) => destination.toggleAttribute('data-index-drop', destination.contains(over)),
      (over) => {
        if (destination.contains(over)) onTransfer(batch)
      },
      () => {
        destination.removeAttribute('data-index-drop')
        stopDrag.current = undefined
        if (source.hasPointerCapture?.(down.pointerId)) source.releasePointerCapture(down.pointerId)
      },
    )
  }
  const rows = useMemo(
    () => gitFileRows(files, mode, collapsed, locale),
    [files, mode, collapsed, locale],
  )
  const treeMinWidth = useMemo(
    () => (mode === 'tree' ? gitFileTreeMinWidth(rows, 88) : undefined),
    [rows, mode],
  )
  const hierarchical = mode !== 'list'
  const rowHeight = 28
  const { container, start, end, onScroll } = useGitFileViewport(
    rows.length,
    rowHeight,
    8,
    initialScrollTop,
    'status',
  )
  const navigate = useGroupNavigation(rows.length, rowHeight, onScroll)
  // Reveal a navigation target once without pinning the viewport or moving keyboard focus.
  const revealed = useRef<{ path?: string; mode: FileViewMode } | null>(null)
  const groupTarget = useRef<string | null>(null)
  useLayoutEffect(() => {
    const node = container.current
    if (!node) return
    if (!groupTarget.current && revealed.current?.mode === mode && revealed.current.path === reveal)
      return
    const target = groupTarget.current ?? reveal
    groupTarget.current = null
    if (target) {
      const index = rows.findIndex((row) => row.file?.path === target)
      if (index < 0) {
        const next = revealFileParents(files, mode, target, collapsed)
        if (next.size !== collapsed.size) setCollapsed(next)
        return
      }
      const top = index * rowHeight
      if (top < node.scrollTop) node.scrollTop = top
      else if (top + rowHeight > node.scrollTop + node.clientHeight)
        node.scrollTop = top + rowHeight - node.clientHeight
      onScroll(node.scrollTop)
    }
    revealed.current = { path: reveal, mode }
  }, [reveal, rows, mode, selected])
  const toggle = (path: string, closed?: boolean) =>
    setCollapsed((current) => {
      const next = new Set(current)
      if (closed ?? !next.has(path)) next.add(path)
      else next.delete(path)
      return next
    })
  const activate = (row: GitFileRow, event: React.MouseEvent | React.KeyboardEvent) => {
    if (!row.file) return toggle(row.path)
    // Only range selection needs the visible paths in display order.
    onSelect(
      row.file,
      event,
      event.shiftKey ? rows.filter((item) => item.file).map((item) => item.path) : undefined,
    )
  }
  return (
    <div
      ref={container}
      style={{ overflowAnchor: 'none' }}
      role={hierarchical ? 'tree' : 'listbox'}
      aria-multiselectable
      tabIndex={0}
      onKeyDown={(event) => {
        if (mode === 'group') navigate(event)
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'a') {
          event.preventDefault()
          event.stopPropagation()
          onSelectAll(files)
        }
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.focus({ preventScroll: true })
      }}
      className="min-h-0 flex-1 overflow-auto"
      onScroll={(event) => {
        const top = event.currentTarget.scrollTop
        onScrollPosition?.(top)
        onScroll(top)
      }}
    >
      <div
        className="relative text-xs"
        style={{ height: rows.length * rowHeight, minWidth: treeMinWidth }}
      >
        <div className="absolute inset-x-0" style={{ top: start * rowHeight }}>
          {rows.slice(start, end).map((row, offset) => {
            if (row.group)
              return (
                <GitFileGroup
                  key={gitFileRowKey(row.path)}
                  group={row.group}
                  index={start + offset}
                  height={rowHeight}
                  expanded={!collapsed.has(row.path)}
                  toggle={(closed) => toggle(row.path, closed)}
                >
                  <GitFileGroupActions
                    root={root}
                    group={row.group}
                    staged={staged}
                    disabled={disabled || pendingIndex}
                    onSelect={(members) => {
                      groupTarget.current = members[0].path
                      if (collapsed.has(row.path)) toggle(row.path, false)
                      onSelectAll(members)
                    }}
                  />
                </GitFileGroup>
              )
            const file = row.file,
              conflict = conflicts.has(row.path)
            const movable = !disabled && !pendingIndex && !conflict ? file : undefined
            return (
              <div
                key={gitFileRowKey(row.path, file)}
                data-file-row={mode === 'group' ? start + offset : undefined}
                role={hierarchical ? 'treeitem' : 'option'}
                aria-level={hierarchical ? row.depth + 1 : undefined}
                aria-selected={file ? selected.has(row.path) : undefined}
                aria-expanded={!file ? !collapsed.has(row.path) : undefined}
                tabIndex={0}
                onPointerDown={(event) => dragFile(event, movable)}
                className={`git-file-row flex items-center gap-1 pr-2 text-xs ${movable ? 'cursor-grab active:cursor-grabbing' : ''} ${file && selected.has(row.path) ? 'bg-row-selected' : 'hover:bg-hover'}`}
                style={{ height: rowHeight, paddingLeft: gitFileRowPadding(row.depth) }}
                title={row.file?.originalPath ? `${row.file.originalPath} → ${row.path}` : row.path}
                onMouseDown={(event) => {
                  if (!(event.target as Element).closest('button,input'))
                    event.currentTarget.focus({ preventScroll: true })
                }}
                onClick={(event) => {
                  if (!dragged.current || !event.detail) activate(row, event)
                }}
                onDoubleClick={(event) => {
                  if (
                    !file ||
                    disabled ||
                    dragged.current ||
                    (event.target as Element).closest('button,input')
                  )
                    return
                  if (!useSettings.getState().builtinTextEditor) return onToggle(file)
                  if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey)
                    editWorktreeFile(root, file.path)
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    activate(row, event)
                  } else if (!file && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
                    event.preventDefault()
                    toggle(row.path, event.key === 'ArrowLeft')
                  }
                }}
                onContextMenu={(event) => {
                  if (file) {
                    event.preventDefault()
                    onMenu(file, event.clientX, event.clientY)
                  }
                }}
              >
                {file ? (
                  <>
                    <Checkbox
                      checked={staged}
                      disabled={disabled}
                      label={t(staged ? 'git.unstageFile' : 'git.stageFile', { path: row.path })}
                      onChange={() => onToggle(file)}
                    />
                    <FileStatusMark
                      status={file.status}
                      conflictLabel={
                        conflict
                          ? t(
                              readyConflicts?.has(row.path)
                                ? '冲突内容已处理，待标记已解决'
                                : 'git.pendingConflict',
                            )
                          : undefined
                      }
                    />
                    <span className="git-file-marker flex w-[14px] shrink-0 items-center justify-center">
                      <FileIcon name={row.path} status={conflict ? 'U' : file.status} size={14} />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="git-file-marker w-[14px]">
                      <Icon
                        name={collapsed.has(row.path) ? 'chevron-right' : 'chevron-down'}
                        size={10}
                      />
                    </span>
                    <span className="git-file-marker flex w-[14px] shrink-0 items-center justify-center">
                      <FileIcon name={row.path} isDir isOpen={!collapsed.has(row.path)} size={14} />
                    </span>
                  </>
                )}
                <span
                  className={`git-file-name min-w-0 flex-1 truncate ${file && !conflict && (file.status === 'A' || file.status === '?' || file.status === 'D' || file.status.startsWith('R')) ? fileStatusClass(file.status) : ''}`}
                >
                  {row.name}
                </span>
                {file && conflict ? (
                  <span className="shrink-0 text-2xs text-conflict">
                    {t(
                      readyConflicts?.has(row.path)
                        ? '冲突内容已处理，待标记已解决'
                        : 'git.pendingConflict',
                    )}
                  </span>
                ) : null}
                {file ? (
                  <button
                    type="button"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-hover"
                    aria-label={t('git.graph.tools')}
                    onClick={(event) => {
                      event.stopPropagation()
                      const rect = event.currentTarget.getBoundingClientRect()
                      onMenu(file, rect.right, rect.bottom + 4, event.currentTarget)
                    }}
                  >
                    <Icon name="more" size={14} />
                  </button>
                ) : null}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
