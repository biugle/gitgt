import { createLayoutObserver } from '../../../shared/layout-observer'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GitFile } from '../lib/ipc'
import { gitFileRows, gitFileRowPadding, gitFileTreeMinWidth } from '../lib/gitGraphFiles'
import { useLocale, useT } from '../i18n'
import { Icon } from './Icon'
import { FileIcon, fileStatusClass } from './FileIcon'
import { Checkbox } from './Checkbox'
const gitFileDragType = 'application/x-gitgt-file-paths'
export function GitStatusFiles({
  files,
  tree,
  selected,
  conflicts,
  readyConflicts,
  staged,
  disabled,
  onSelect,
  onToggle,
  onSelectAll,
  onMenu,
  onDropFiles,
  initialScrollTop = 0,
  onScrollPosition,
}: {
  initialScrollTop?: number
  onScrollPosition?: (top: number) => void
  files: GitFile[]
  tree: boolean
  selected: Set<string>
  conflicts: Set<string>
  readyConflicts?: Set<string>
  staged: boolean
  disabled: boolean
  onSelect: (
    file: GitFile,
    event: Pick<React.MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>,
    visiblePaths: string[],
  ) => void
  onToggle: (file: GitFile) => void
  onSelectAll: () => void
  onMenu: (file: GitFile, x: number, y: number, anchor?: HTMLElement) => void
  onDropFiles: (sourceStaged: boolean, paths: string[]) => void
}) {
  const locale = useLocale()
  const t = useT(),
    [collapsed, setCollapsed] = useState<Set<string>>(new Set()),
    [viewport, setViewport] = useState({ top: 0, height: 240 }),
    [dropActive, setDropActive] = useState(false),
    container = useRef<HTMLDivElement>(null)
  const rows = useMemo(
    () => gitFileRows(files, tree, collapsed, locale),
    [files, tree, collapsed, locale],
  )
  const treeMinWidth = useMemo(
    () => (tree ? gitFileTreeMinWidth(rows, 88) : undefined),
    [rows, tree],
  )
  useEffect(() => {
    const node = container.current
    if (!node) return
    const observer = createLayoutObserver(() =>
      setViewport((current) =>
        current.height === node.clientHeight ? current : { ...current, height: node.clientHeight },
      ),
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const restored = useRef(false)
  useEffect(() => {
    const node = container.current
    if (!node || !rows.length || restored.current) return
    restored.current = true
    node.scrollTop = initialScrollTop
    setViewport((current) => ({ ...current, top: node.scrollTop }))
  }, [rows.length, initialScrollTop])
  const toggle = (path: string) =>
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  const start = Math.min(
      Math.max(0, rows.length - Math.ceil(viewport.height / 28)),
      Math.max(0, Math.floor(viewport.top / 28) - 8),
    ),
    end = Math.min(rows.length, Math.ceil((viewport.top + viewport.height) / 28) + 8)
  return (
    <div
      ref={container}
      role={tree ? 'tree' : 'listbox'}
      aria-multiselectable
      tabIndex={0}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'a') {
          event.preventDefault()
          event.stopPropagation()
          onSelectAll()
        }
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.focus({ preventScroll: true })
      }}
      onDragOver={(event) => {
        if (disabled || !Array.from(event.dataTransfer.types).includes(gitFileDragType)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setDropActive(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropActive(false)
      }}
      onDragEnd={() => setDropActive(false)}
      onDrop={(event) => {
        if (disabled || !Array.from(event.dataTransfer.types).includes(gitFileDragType)) return
        event.preventDefault()
        event.stopPropagation()
        setDropActive(false)
        try {
          const payload: unknown = JSON.parse(event.dataTransfer.getData(gitFileDragType))
          if (
            typeof payload === 'object' &&
            payload !== null &&
            'sourceStaged' in payload &&
            typeof payload.sourceStaged === 'boolean' &&
            'paths' in payload &&
            Array.isArray(payload.paths) &&
            payload.paths.every((path) => typeof path === 'string')
          )
            onDropFiles(payload.sourceStaged, payload.paths)
        } catch {
          // Ignore stale or malformed drag data without disturbing the file lists.
        }
      }}
      className={`min-h-0 flex-1 overflow-auto ${dropActive ? 'bg-accent/10 outline outline-1 outline-accent/40' : ''}`}
      onScroll={(event) => {
        const top = event.currentTarget.scrollTop
        onScrollPosition?.(top)
        setViewport((current) =>
          Math.floor(current.top / 28) === Math.floor(top / 28) ? current : { ...current, top },
        )
      }}
    >
      <div
        className="relative text-xs"
        style={{ height: rows.length * 28, minWidth: treeMinWidth }}
      >
        <div className="absolute inset-x-0" style={{ top: start * 28 }}>
          {rows.slice(start, end).map((row) => {
            const file = row.file,
              conflict = conflicts.has(row.path)
            return (
              <div
                key={row.path}
                role={tree ? 'treeitem' : 'option'}
                aria-level={tree ? row.depth + 1 : undefined}
                aria-selected={file ? selected.has(row.path) : undefined}
                aria-expanded={!file ? !collapsed.has(row.path) : undefined}
                tabIndex={0}
                draggable={Boolean(file && !disabled && !conflict)}
                className={`git-file-row flex h-7 items-center gap-1 pr-2 text-xs ${file && !disabled && !conflict ? 'cursor-grab active:cursor-grabbing' : ''} ${selected.has(row.path) ? 'bg-row-selected' : 'hover:bg-hover'}`}
                style={{ paddingLeft: gitFileRowPadding(row.depth) }}
                title={row.file?.originalPath ? `${row.file.originalPath} → ${row.path}` : row.path}
                onDragStart={(event) => {
                  if (!file || disabled || conflict) {
                    event.preventDefault()
                    return
                  }
                  const paths = selected.has(file.path)
                    ? files
                        .filter(
                          (candidate) =>
                            selected.has(candidate.path) && !conflicts.has(candidate.path),
                        )
                        .map((candidate) => candidate.path)
                    : [file.path]
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData(
                    gitFileDragType,
                    JSON.stringify({ sourceStaged: staged, paths }),
                  )
                }}
                onMouseDown={(event) => {
                  if (!(event.target as Element).closest('button,input'))
                    event.currentTarget.focus({ preventScroll: true })
                }}
                onClick={(event) =>
                  file
                    ? onSelect(
                        file,
                        event,
                        rows.filter((row) => row.file).map((row) => row.path),
                      )
                    : toggle(row.path)
                }
                onDoubleClick={() => {
                  if (file && !disabled) onToggle(file)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    if (file)
                      onSelect(
                        file,
                        event,
                        rows.filter((row) => row.file).map((row) => row.path),
                      )
                    else toggle(row.path)
                  }
                  if (!file && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
                    event.preventDefault()
                    toggle(row.path)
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
                    <span
                      className={`git-file-marker git-file-status ${conflict ? 'text-conflict' : fileStatusClass(file.status)}`}
                      aria-label={
                        conflict
                          ? t(
                              readyConflicts?.has(row.path)
                                ? '冲突内容已处理，待标记已解决'
                                : 'git.pendingConflict',
                            )
                          : file.status
                      }
                    >
                      {conflict ? (
                        <Icon name="warning" size={15} />
                      ) : file.status === '?' ? (
                        'A'
                      ) : (
                        file.status
                      )}
                    </span>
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
