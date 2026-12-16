import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useGit } from '../store/git'
import { useUi } from '../store/ui'
import { createBranch } from '../lib/actions'
import { absoluteTime, shortSha } from '../lib/format'
import { Icon } from './Icon'
import { ContextMenu, type MenuItem } from './ContextMenu'
import type { GitBranch } from '../lib/ipc'
import { useT } from '../i18n'
import { useBranchPages } from '../lib/useBranchPages'
import { VirtualList } from './VirtualList'
import { dismissOnBackdrop } from './dialogBackdrop'
import { orderBranchesForDisplay } from '../lib/branchOrder'

/** A searchable, cursor-paged branch list. Only scrolling requests subsequent pages. */
export function BranchMenu({
  root,
  remoteOnly = false,
  onClose: close,
  onPick,
  onLocate,
  worktreeBranches = null,
  actions,
}: {
  root: string
  remoteOnly?: boolean
  onClose: () => void
  onPick: (branch: GitBranch, skipConfirmation?: boolean) => void
  onLocate?: (branch: GitBranch) => void
  worktreeBranches?: ReadonlySet<string> | null
  actions: (branch: GitBranch) => MenuItem[]
}) {
  const t = useT(),
    busy = useGit((state) => state.busy)
  const [query, setQuery] = useState(''),
    [highlight, setHighlight] = useState<string | null>(null),
    [creating, setCreating] = useState(false)
  const [context, setContext] = useState<{
    x: number
    y: number
    branch: GitBranch
    keyboardOpened?: boolean
    returnFocus?: HTMLElement
  } | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const pages = useBranchPages(root, query, remoteOnly),
    data = pages.data
  const shown = useMemo(
    () => orderBranchesForDisplay(data?.branches ?? [], data?.current ?? '', worktreeBranches),
    [data?.branches, data?.current, worktreeBranches],
  )
  const createName = query.trim()
  const canCreate =
    !remoteOnly &&
    !!data &&
    !data.hasMore &&
    !!createName &&
    !shown.some((branch) => branch.name === createName)
  const keyForBranch = (branch: GitBranch) => `${branch.kind}:${branch.name}`
  const index =
    highlight === 'create'
      ? shown.length
      : shown.findIndex((branch) => keyForBranch(branch) === highlight)
  const openContextMenu = (
    branch: GitBranch,
    trigger: HTMLElement,
    keyboardOpened: boolean,
    returnFocus = trigger,
  ) => {
    const rect = trigger.getBoundingClientRect()
    setContext({
      x: keyboardOpened ? rect.right : rect.left,
      y: rect.top,
      branch,
      keyboardOpened,
      returnFocus: keyboardOpened ? returnFocus : undefined,
    })
  }
  const closeContextMenu = () => {
    const target = context?.keyboardOpened ? context.returnFocus : undefined
    setContext(null)
    if (target?.isConnected) target.focus({ preventScroll: true })
  }
  const total = shown.length + (canCreate ? 1 : 0)
  const dismiss = useCallback(() => {
    if (busy !== null || creating || useUi.getState().confirmReq) return
    setContext(null)
    close()
  }, [busy, close, creating])
  const rows = useMemo(() => {
    const result: (
      | { kind: 'heading'; label: string }
      | { kind: 'branch'; branch: GitBranch; index: number }
      | { kind: 'create'; index: number }
    )[] = []
    let previous = ''
    shown.forEach((branch, index) => {
      if (branch.kind !== previous)
        result.push({
          kind: 'heading',
          label: t(branch.kind === 'local' ? 'branch.local' : 'branch.remote'),
        })
      previous = branch.kind
      result.push({ kind: 'branch', branch, index })
    })
    if (canCreate) result.push({ kind: 'create', index: shown.length })
    return result
  }, [shown, canCreate, t])
  useEffect(() => setHighlight(null), [query, root])
  const rowKeys = useMemo(
    () =>
      rows.map((row) =>
        row.kind === 'heading'
          ? `heading:${row.label}`
          : row.kind === 'create'
            ? 'create'
            : keyForBranch(row.branch),
      ),
    [rows],
  )
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!dialogRef.current?.contains(document.activeElement)) return
      if (event.key === 'Escape' && !context && !useUi.getState().confirmReq) {
        event.preventDefault()
        dismiss()
      }
      if (event.key === 'Tab') {
        const controls = [
          ...dialogRef.current.querySelectorAll<HTMLElement>('input,button:not(:disabled)'),
        ]
        if (document.activeElement === (event.shiftKey ? controls[0] : controls.at(-1))) {
          event.preventDefault()
          ;(event.shiftKey ? controls.at(-1) : controls[0])?.focus()
        }
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [context, dismiss])
  const pick = (branch: GitBranch, skipConfirmation = false) => {
    if (busy !== null) return
    close()
    if (!branch.current) {
      if (skipConfirmation) onPick(branch, true)
      else onPick(branch)
    }
  }
  const runCreate = () => {
    if (!canCreate || creating || busy !== null) return
    setCreating(true)
    void createBranch(root, createName).then((ok) => {
      setCreating(false)
      if (ok) close()
    })
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4"
      onMouseDown={(event) => dismissOnBackdrop(event, dismiss)}
    >
      <div
        ref={dialogRef}
        role="dialog"
        data-git-dialog
        data-shortcut-dialog
        aria-modal="true"
        aria-label={t('branch.searchPlaceholder')}
        className="flex h-[480px] max-h-[calc(100dvh-32px)] w-[560px] max-w-[92vw] flex-col overflow-hidden rounded-dialog border border-line-soft bg-panel shadow-dialog"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-1.5 border-b border-line px-3 py-2">
          <button
            aria-label={t('status.fetchTip')}
            title={t('status.fetchTip')}
            disabled={busy !== null}
            onClick={() => void useGit.getState().fetch(root).then(pages.refresh)}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-hover"
          >
            <Icon
              name={busy === 'fetch' ? 'spinner' : 'refresh'}
              size={14}
              className={busy === 'fetch' ? 'animate-spin' : ''}
            />
          </button>
          <input
            autoFocus
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label={t('branch.searchPlaceholder')}
            placeholder={t('branch.searchPlaceholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted placeholder:opacity-100"
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const next = Math.max(
                  0,
                  Math.min(total - 1, index + (event.key === 'ArrowDown' ? 1 : -1)),
                )
                setHighlight(
                  next === shown.length && canCreate
                    ? 'create'
                    : shown[next]
                      ? keyForBranch(shown[next])
                      : null,
                )
              } else if (event.key === 'Enter') {
                event.preventDefault()
                if (index === shown.length) runCreate()
                else if (shown[index]) pick(shown[index], true)
              } else if (
                event.key === 'ArrowLeft' &&
                event.currentTarget.selectionStart === 0 &&
                event.currentTarget.selectionEnd === 0
              ) {
                const branch = shown[index >= 0 ? index : 0]
                const target = branch
                  ? [
                      ...(dialogRef.current?.querySelectorAll<HTMLElement>('[data-branch-ref]') ??
                        []),
                    ].find((row) => row.dataset.branchRef === keyForBranch(branch))
                  : undefined
                if (branch && target) {
                  event.preventDefault()
                  openContextMenu(branch, target, true, event.currentTarget)
                }
              } else if (event.key === 'ArrowRight' && onLocate && shown[index]) {
                event.preventDefault()
                onLocate(shown[index])
              }
            }}
          />
          {data?.detached ? <span className="shrink-0 text-2xs text-warning">HEAD</span> : null}

          <button
            aria-label={t('common.close')}
            title={t('common.close')}
            onClick={close}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-hover"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        <VirtualList
          fill
          count={rows.length}
          rowHeight={36}
          removedRows={pages.removed}
          prependedRows={pages.prepended}
          onStart={() => {
            if (pages.hasPrevious && !pages.loading) void pages.loadPrevious()
          }}
          rowKeys={rowKeys}
          selectionKey={highlight ?? ''}
          selectedIndex={rows.findIndex((row) => row.kind !== 'heading' && row.index === index)}
          label={t('branch.searchPlaceholder')}
          onEnd={() => {
            if (data?.hasMore && !pages.loading) void pages.loadMore()
          }}
        >
          {(at) => {
            const row = rows[at]
            if (row.kind === 'heading')
              return (
                <h3 className="flex h-full items-center px-3 text-2xs font-medium text-muted">
                  {row.label}
                </h3>
              )
            if (row.kind === 'create')
              return (
                <button
                  disabled={creating || busy !== null}
                  onClick={runCreate}
                  title={t('branch.createTip', { name: createName })}
                  className="flex h-full w-full items-center gap-2 px-3 text-accent"
                >
                  <Icon name={creating ? 'spinner' : 'plus'} size={13} />
                  <span className="min-w-0 truncate">
                    {t('branch.create', { name: createName })}
                  </span>
                </button>
              )
            const branch = row.branch
            return (
              <button
                data-active={row.index === index}
                data-branch-ref={`${branch.kind}:${branch.name}`}
                onMouseEnter={() => setHighlight(keyForBranch(branch))}
                onClick={() => (onLocate ? onLocate(branch) : pick(branch))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    event.stopPropagation()
                    pick(branch, true)
                  } else if (event.key === 'ArrowLeft') {
                    event.preventDefault()
                    event.stopPropagation()
                    openContextMenu(branch, event.currentTarget, true)
                  }
                }}
                onDoubleClick={() => {
                  if (onLocate) pick(branch)
                }}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setContext({ x: event.clientX, y: event.clientY, branch })
                }}
                className={`flex h-full w-full items-center gap-2 whitespace-nowrap px-3 text-left ${row.index === index ? 'bg-active' : ''}`}
                title={`${branch.name}${branch.subject ? '\n' + branch.subject : ''}${branch.kind === 'local' && branch.name !== data?.current && worktreeBranches?.has(branch.name) ? `\n${t('git.repo.usedByWorktree')}` : ''}`}
              >
                <Icon
                  name="git"
                  size={13}
                  className={`shrink-0 ${branch.kind === 'local' && branch.name !== data?.current && worktreeBranches?.has(branch.name) ? 'text-warning' : branch.current ? 'text-accent' : 'text-muted'}`}
                />
                <span
                  className={`min-w-0 max-w-[40%] truncate text-sm text-fg ${branch.name === data?.current ? 'font-semibold' : ''}`}
                >
                  {branch.name}
                </span>
                <span className="min-w-0 flex-1 truncate text-2xs text-muted">
                  {branch.subject || branch.sha}
                </span>
                {branch.time ? (
                  <span
                    className="max-w-[55%] shrink-0 truncate text-2xs text-muted"
                    title={`${shortSha(branch.sha)} · ${absoluteTime(branch.time)}`}
                  >
                    {shortSha(branch.sha)} · {absoluteTime(branch.time)}
                  </span>
                ) : null}
                {branch.current ? (
                  <Icon name="check" size={11} className="shrink-0 text-accent" />
                ) : null}
              </button>
            )
          }}
        </VirtualList>
        {pages.loading ? (
          <p className="shrink-0 px-3 py-2 text-xs text-muted">{t('branch.loading')}</p>
        ) : !shown.length && data && !canCreate ? (
          <p className="px-3 py-8 text-center text-sm text-muted">
            {t(query ? 'branch.noMatch' : 'branch.empty')}
          </p>
        ) : null}
      </div>
      {context ? (
        <ContextMenu
          {...context}
          items={actions(context.branch)}
          dismissOnHorizontalArrow={context.keyboardOpened}
          focusFirstOnOpen
          onClose={closeContextMenu}
        />
      ) : null}
    </div>
  )
}
