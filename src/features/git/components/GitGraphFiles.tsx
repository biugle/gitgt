import type { FileViewMode } from '../../../shared/repository-views'
import { GitFileGroup, useGroupNavigation } from './GitFileGroup'
import { useGitFileViewport } from '../lib/useGitFileViewport'
import { ContextMenu } from './ContextMenu'
import { gitFileMenu } from '../lib/gitFileMenu'
import { editWorktreeFile, useEditorMenu } from '../lib/worktreeEditor'
import { useSettings } from '../store/settings'
import { useGitFilePresence } from '../lib/useGitFilePresence'
import { useWorkspace } from '../store/workspace'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GitFile } from '../lib/ipc'
import {
  gitFileRows,
  revealFileParents,
  gitFileRowKey,
  gitFileRowPadding,
  gitFileTreeMinWidth,
} from '../lib/gitGraphFiles'
import { currentLocale, t } from '../i18n'
import { isImagePath } from '../lib/gitImages'
import { Icon } from './Icon'
import { FileIcon, FileStatusMark } from './FileIcon'
import { selectListedRows } from '../lib/gitLineSelection'
import { useAiAvailable, aiLabel, attachAi, reviewAi, checkAi } from '../../ai/entry'

export function GitGraphFiles({
  files,
  mode = 'list',
  selected,
  onSelect,
  revision = null,
  parent = '',
  readOnly = false,
  revealSelected = false,
  onChooseHistoryLine,
}: {
  files: GitFile[]
  mode?: FileViewMode
  selected: string
  onSelect: (path: string) => void
  revision?: string | null
  parent?: string
  readOnly?: boolean
  revealSelected?: boolean
  onChooseHistoryLine?: (file: GitFile) => void
}) {
  const aiEnabled = useAiAvailable()
  const [multi, setMulti] = useState<string[]>([])
  const anchor = useRef('')
  const root = useWorkspace((state) => state.activeRootId) ?? ''
  const [menu, setMenu] = useState<{ x: number; y: number; path: string } | null>(null)
  const exists = useGitFilePresence(root, menu?.path ?? null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const locale = currentLocale()
  const rows = useMemo(
    () => gitFileRows(files, mode, collapsed, locale),
    [files, mode, collapsed, locale],
  )
  const treeMinWidth = useMemo(
    () => (mode === 'tree' ? gitFileTreeMinWidth(rows, 52) : undefined),
    [rows, mode],
  )
  const hierarchical = mode !== 'list'
  const rowHeight = 24
  const viewKey = JSON.stringify([root, revision, parent, mode])
  const { container, start, end, onScroll } = useGitFileViewport(
    rows.length,
    rowHeight,
    6,
    0,
    viewKey,
  )
  const navigate = useGroupNavigation(rows.length, rowHeight, onScroll)
  const selectedIndex = useMemo(
    () => (revealSelected && selected ? rows.findIndex((row) => row.file?.path === selected) : -1),
    [rows, revealSelected, selected],
  )
  const revealed = useRef<{ view: string; path: string } | null>(null)
  // A collapsed section changes the selected row's index, not the navigation target.
  useLayoutEffect(() => {
    if (!revealSelected || !selected) {
      revealed.current = null
      return
    }
    if (
      mode === 'group' &&
      revealed.current?.view === viewKey &&
      revealed.current.path === selected
    )
      return
    if (mode === 'group' && selectedIndex < 0) {
      const next = revealFileParents(files, mode, selected, collapsed)
      if (next.size !== collapsed.size) setCollapsed(next)
      return
    }
    const node = container.current
    if (selectedIndex < 0 || !node?.clientHeight) return
    revealed.current = { view: viewKey, path: selected }
    const top = selectedIndex * rowHeight
    if (top < node.scrollTop) node.scrollTop = top
    else if (top + rowHeight > node.scrollTop + node.clientHeight)
      node.scrollTop = top + rowHeight - node.clientHeight
    else return
    onScroll(node.scrollTop)
  }, [viewKey, selected, selectedIndex, revealSelected])
  useLayoutEffect(() => {
    setCollapsed(new Set())
    setMulti([])
    setMenu(null)
    anchor.current = ''
  }, [root, revision, parent, mode, readOnly])
  const toggle = (path: string, closed?: boolean) =>
    setCollapsed((current) => {
      const next = new Set(current)
      if (closed ?? !next.has(path)) next.add(path)
      else next.delete(path)
      return next
    })
  const visiblePaths = useMemo(() => rows.filter((row) => row.file).map((row) => row.path), [rows])
  const selectedPaths = useMemo(() => {
    if (!multi.length) return selected ? [selected] : []
    const available = new Set(files.map((file) => file.path))
    return multi.filter((path) => available.has(path))
  }, [files, multi, selected])
  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths])
  const menuPaths = menu ? (selectedSet.has(menu.path) ? selectedPaths : [menu.path]) : []
  const editor = useEditorMenu(
    root,
    !readOnly && menuPaths.length === 1 ? menu?.path : undefined,
    revision === null ? 'working' : 'history',
  )
  const menuFile = menu && files.find((file) => file.path === menu.path)
  const scope = {
    kind: revision ? ('commit' as const) : ('changes' as const),
    revision: revision ?? '',
    parent,
    paths: menuPaths,
  }
  return (
    <>
      <div
        ref={container}
        style={{ overflowAnchor: 'none' }}
        className="min-h-0 flex-1 overflow-auto"
        role={hierarchical ? 'tree' : 'list'}
        onKeyDown={mode === 'group' ? navigate : undefined}
        onScroll={(event) => onScroll(event.currentTarget.scrollTop)}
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
                  />
                )
              return (
                <button
                  key={gitFileRowKey(row.path, row.file)}
                  data-file-row={mode === 'group' ? start + offset : undefined}
                  role={hierarchical ? 'treeitem' : 'listitem'}
                  aria-level={hierarchical ? row.depth + 1 : undefined}
                  aria-expanded={!row.file ? !collapsed.has(row.path) : undefined}
                  aria-selected={Boolean(row.file && selectedSet.has(row.path))}
                  className={`git-file-row flex w-full items-center gap-1 pr-3 text-left text-xs ${row.file && selectedSet.has(row.path) ? 'bg-row-selected' : 'hover:bg-hover'}`}
                  style={{ height: rowHeight, paddingLeft: gitFileRowPadding(row.depth) }}
                  title={
                    row.file?.originalPath ? `${row.file.originalPath} → ${row.path}` : row.path
                  }
                  onClick={(event) => {
                    if (!row.file) {
                      toggle(row.path)
                      return
                    }
                    if (
                      !readOnly &&
                      aiEnabled &&
                      (event.metaKey || event.ctrlKey || event.shiftKey)
                    ) {
                      const result = selectListedRows(
                        visiblePaths,
                        selectedPaths,
                        anchor.current || selected,
                        row.path,
                        event,
                      )
                      anchor.current = result.anchor
                      // Shift spans visible rows. Additive gestures also retain selections
                      // inside collapsed sections, but never outside the current file set.
                      if (collapsed.size && (event.metaKey || event.ctrlKey)) {
                        const visible = new Set(visiblePaths)
                        result.paths = selectedPaths
                          .filter((path) => !visible.has(path))
                          .concat(result.paths)
                      }
                      setMulti(result.paths)
                      onSelect(
                        result.paths.includes(row.path) ? row.path : (result.paths.at(-1) ?? ''),
                      )
                    } else {
                      anchor.current = row.path
                      setMulti([])
                      onSelect(row.path)
                    }
                  }}
                  onDoubleClick={(event) => {
                    if (
                      row.file &&
                      !readOnly &&
                      useSettings.getState().builtinTextEditor &&
                      !event.ctrlKey &&
                      !event.metaKey &&
                      !event.shiftKey &&
                      !event.altKey
                    )
                      editWorktreeFile(root, row.path)
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    if (row.file && !readOnly) {
                      if (!selectedSet.has(row.path)) {
                        setMulti([])
                        anchor.current = row.path
                        onSelect(row.path)
                      }
                      setMenu({ x: event.clientX, y: event.clientY, path: row.path })
                    }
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
                      <FileStatusMark status={row.file.status} />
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
                        <FileIcon
                          name={row.path}
                          isDir
                          isOpen={!collapsed.has(row.path)}
                          size={14}
                        />
                      </span>
                    </>
                  )}
                  <span className="git-file-name min-w-0 flex-1 truncate">{row.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      {menu ? (
        <ContextMenu
          {...menu}
          items={[
            ...(aiEnabled
              ? [
                  {
                    label: aiLabel(locale, 'AI 总结'),
                    tone: 'ai' as const,
                    icon: 'sparkle' as const,
                    onClick: () => reviewAi(root, scope, aiLabel(locale, 'AI 总结')),
                  },
                  {
                    label: aiLabel(locale, 'AI 检查'),
                    tone: 'ai' as const,
                    icon: 'sparkle' as const,
                    onClick: () => checkAi(root, scope, aiLabel(locale, 'AI 检查')),
                  },
                  {
                    label: aiLabel(locale, '加入会话'),
                    tone: 'ai' as const,
                    icon: 'sparkle' as const,
                    onClick: () => attachAi(root, scope, menuPaths.join(', ')),
                  },
                ]
              : []),
            ...(menuPaths.length > 1 && aiEnabled
              ? []
              : gitFileMenu(
                  root,
                  menu.path,
                  revision,
                  false,
                  exists,
                  editor,
                  onChooseHistoryLine && menuFile && menuPaths.length === 1
                    ? {
                        label: t('行历史'),
                        disabled: isImagePath(menuFile.path),
                        onClick: () => onChooseHistoryLine(menuFile),
                      }
                    : undefined,
                  revision ? menu.path : menuFile?.originalPath || menu.path,
                )),
          ]}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </>
  )
}
