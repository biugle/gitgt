import { ContextMenu } from './ContextMenu'
import { gitFileMenu } from '../lib/gitFileMenu'
import { useGitFilePresence } from '../lib/useGitFilePresence'
import { useWorkspace } from '../store/workspace'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GitFile } from '../lib/ipc'
import { gitFileRows, gitFileRowPadding, gitFileTreeMinWidth } from '../lib/gitGraphFiles'
import { currentLocale } from '../i18n'
import { Icon } from './Icon'
import { FileIcon, fileStatusClass, isConflictFileStatus } from './FileIcon'

export function GitGraphFiles({
  files,
  tree,
  selected,
  onSelect,
  revision = null,
}: {
  files: GitFile[]
  tree: boolean
  selected: string
  onSelect: (path: string) => void
  revision?: string | null
}) {
  const root = useWorkspace((state) => state.activeRootId) ?? ''
  const [menu, setMenu] = useState<{ x: number; y: number; path: string } | null>(null)
  const exists = useGitFilePresence(root, menu?.path ?? null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set()),
    [viewport, setViewport] = useState({ top: 0, height: 240 })
  const container = useRef<HTMLDivElement>(null),
    locale = currentLocale()
  const rows = useMemo(
    () => gitFileRows(files, tree, collapsed, locale),
    [files, tree, collapsed, locale],
  )
  const treeMinWidth = useMemo(
    () => (tree ? gitFileTreeMinWidth(rows, 52) : undefined),
    [rows, tree],
  )
  useEffect(() => {
    setCollapsed(new Set())
    if (container.current) container.current.scrollTop = 0
  }, [files, tree])
  useEffect(() => {
    const node = container.current
    if (!node) return
    const observer = new ResizeObserver(() =>
      setViewport((current) => ({ ...current, height: node.clientHeight })),
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const toggle = (path: string, closed?: boolean) =>
    setCollapsed((current) => {
      const next = new Set(current)
      if (closed ?? !next.has(path)) next.add(path)
      else next.delete(path)
      return next
    })
  const start = Math.min(
      Math.max(0, rows.length - Math.ceil(viewport.height / 24)),
      Math.max(0, Math.floor(viewport.top / 24) - 6),
    ),
    end = Math.min(rows.length, Math.ceil((viewport.top + viewport.height) / 24) + 6)
  return (
    <>
      <div
        ref={container}
        className="min-h-0 flex-1 overflow-auto"
        role={tree ? 'tree' : 'list'}
        onScroll={(event) => {
          const top = event.currentTarget.scrollTop
          setViewport((current) =>
            Math.floor(current.top / 24) === Math.floor(top / 24) ? current : { ...current, top },
          )
        }}
      >
        <div
          className="relative text-xs"
          style={{ height: rows.length * 24, minWidth: treeMinWidth }}
        >
          <div className="absolute inset-x-0" style={{ top: start * 24 }}>
            {rows.slice(start, end).map((row) => (
              <button
                key={row.path}
                role={tree ? 'treeitem' : 'listitem'}
                aria-level={tree ? row.depth + 1 : undefined}
                aria-expanded={!row.file ? !collapsed.has(row.path) : undefined}
                aria-selected={Boolean(row.file && selected === row.path)}
                className={`git-file-row flex h-6 w-full items-center gap-1 pr-3 text-left text-xs ${row.file && selected === row.path ? 'bg-row-selected' : 'hover:bg-hover'}`}
                style={{ paddingLeft: gitFileRowPadding(row.depth) }}
                title={row.file?.originalPath ? `${row.file.originalPath} → ${row.path}` : row.path}
                onClick={() => (row.file ? onSelect(row.path) : toggle(row.path))}
                onContextMenu={(event) => {
                  event.preventDefault()
                  if (row.file) setMenu({ x: event.clientX, y: event.clientY, path: row.path })
                }}
                onKeyDown={(event) => {
                  if (!row.file && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
                    event.preventDefault()
                    toggle(row.path, event.key === 'ArrowLeft')
                  }
                }}
              >
                {row.file ? (
                  <>
                    <span
                      className={`git-file-marker git-file-status ${fileStatusClass(row.file.status)}`}
                      aria-label={row.file.status}
                    >
                      {isConflictFileStatus(row.file.status) ? (
                        <Icon name="warning" size={14} />
                      ) : row.file.status === '?' ? (
                        'A'
                      ) : (
                        row.file.status
                      )}
                    </span>
                    <span className="git-file-marker w-[14px]">
                      <FileIcon name={row.path} status={row.file.status} size={14} />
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
                    <span className="git-file-marker w-[14px]">
                      <FileIcon name={row.path} isDir isOpen={!collapsed.has(row.path)} size={14} />
                    </span>
                  </>
                )}
                <span className="git-file-name min-w-0 flex-1 truncate">{row.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {menu ? (
        <ContextMenu
          {...menu}
          items={gitFileMenu(root, menu.path, revision, false, exists)}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </>
  )
}
