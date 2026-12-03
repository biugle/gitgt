import { useEffect, useMemo, useRef, useState } from 'react'
import type { GitFile } from '../lib/ipc'
import { gitFileRows } from '../lib/gitGraphFiles'
import { useLocale, useT } from '../i18n'
import { Icon } from './Icon'
import { FileIcon, fileStatusClass } from './FileIcon'
import { Checkbox } from './Checkbox'
export function GitStatusFiles({
  files,
  tree,
  selected,
  conflicts,
  staged,
  disabled,
  onSelect,
  onToggle,
  onSelectAll,
  onMenu,
  initialScrollTop = 0,
  onScrollPosition,
}: {
  initialScrollTop?: number
  onScrollPosition?: (top: number) => void
  files: GitFile[]
  tree: boolean
  selected: Set<string>
  conflicts: Set<string>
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
}) {
  const locale = useLocale()
  const t = useT(),
    [collapsed, setCollapsed] = useState<Set<string>>(new Set()),
    [viewport, setViewport] = useState({ top: 0, height: 240 }),
    container = useRef<HTMLDivElement>(null)
  const rows = useMemo(
    () => gitFileRows(files, tree, collapsed, locale),
    [files, tree, collapsed, locale],
  )
  useEffect(() => {
    const node = container.current
    if (!node) return
    const observer = new ResizeObserver(() =>
      setViewport((current) => ({ ...current, height: node.clientHeight })),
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
      className="min-h-0 flex-1 overflow-auto"
      onScroll={(event) => {
        const top = event.currentTarget.scrollTop
        onScrollPosition?.(top)
        setViewport((current) =>
          Math.floor(current.top / 28) === Math.floor(top / 28) ? current : { ...current, top },
        )
      }}
    >
      <div className="relative" style={{ height: rows.length * 28 }}>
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
                className={`git-file-row flex h-7 items-center gap-1 pr-2 text-xs ${selected.has(row.path) ? 'bg-row-selected' : 'hover:bg-hover'}`}
                style={{ paddingLeft: 12 + row.depth * 14 }}
                title={row.file?.originalPath ? `${row.file.originalPath} → ${row.path}` : row.path}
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
                      className={`git-file-status ${conflict ? 'text-conflict' : fileStatusClass(file.status)}`}
                      aria-label={conflict ? t('git.pendingConflict') : file.status}
                    >
                      {conflict ? (
                        <Icon name="warning" size={15} />
                      ) : file.status === '?' ? (
                        'A'
                      ) : (
                        file.status
                      )}
                    </span>
                    <span className="flex w-[14px] shrink-0 items-center justify-center">
                      <FileIcon name={row.path} status={conflict ? 'U' : file.status} size={14} />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="w-[14px] shrink-0" />
                    <span className="flex w-4 shrink-0 items-center justify-center">
                      <Icon
                        name={collapsed.has(row.path) ? 'chevron-right' : 'chevron-down'}
                        size={10}
                      />
                    </span>
                    <span className="flex w-[14px] shrink-0 items-center justify-center">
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
                    {t('git.pendingConflict')}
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
