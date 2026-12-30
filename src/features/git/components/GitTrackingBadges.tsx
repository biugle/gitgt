import { useCallback, useEffect, useRef, useState } from 'react'
import { currentLocale, useT } from '../i18n'
import { absoluteTime, shortSha } from '../lib/format'
import { jumpToGitCommit } from '../lib/gitGraphState'
import { api, type GitBranch, type GitTrackingDirection, type GitTrackingPage } from '../lib/ipc'
import { useGitRead } from '../lib/useGitRead'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { Icon } from './Icon'

type Target = {
  direction: GitTrackingDirection
  anchor: HTMLButtonElement
  focus: boolean
}

export function GitTrackingBadges({
  root,
  branch,
}: {
  root: string
  branch: Pick<GitBranch, 'name' | 'ahead' | 'behind'>
}) {
  const t = useT()
  const [target, setTarget] = useState<Target | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clear = () => clearTimeout(timer.current)
  useEffect(() => clear, [])
  const read = useCallback(
    (id: string, offset: number, snapshot: string) =>
      api.gitTrackingCommits(root, id, branch.name, target!.direction, offset, snapshot),
    [root, branch.name, target?.direction],
  )
  const close = () => {
    clear()
    if (target && document.activeElement?.closest('[data-context-menu]'))
      target.anchor.focus({ preventScroll: true })
    setTarget(null)
  }
  return (
    <span
      className="inline-flex shrink-0 items-center gap-2"
      onMouseEnter={clear}
      onMouseLeave={() => {
        clear()
        if (target && !target.focus) timer.current = setTimeout(close, 220)
      }}
    >
      {(['ahead', 'behind'] as const).map((direction) => {
        const count = branch[direction]
        if (!count) return null
        const open = target?.direction === direction
        const label = t(direction === 'ahead' ? 'git.tracking.ahead' : 'git.tracking.behind', {
          branch: branch.name,
          count,
        })
        return (
          <button
            key={direction}
            data-tracking={direction}
            title={open ? undefined : label}
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={open}
            className={`git-tracking-badge git-tracking-${direction} inline-flex items-center rounded px-1 tabular-nums gap-0.5 border text-2xs transition-colors duration-fast`}
            onMouseEnter={(event) => {
              clear()
              if (open || target?.focus) return
              const anchor = event.currentTarget
              timer.current = setTimeout(
                () => {
                  if (
                    !anchor.isConnected ||
                    document.querySelector('[data-git-dialog]') ||
                    (!target && document.querySelector('[data-context-menu]'))
                  )
                    return
                  setTarget({ direction, anchor, focus: false })
                },
                target ? 100 : 260,
              )
            }}
            onClick={(event) => {
              clear()
              if (open && target.focus) close()
              else setTarget({ direction, anchor: event.currentTarget, focus: true })
            }}
          >
            <span className="git-tracking-arrow" aria-hidden="true">
              {direction === 'ahead' ? '↑' : '↓'}
            </span>
            {count}
          </button>
        )
      })}
      {target && (
        <GitCommitRangeMenu
          key={target.direction}
          root={root}
          anchor={target.anchor}
          focus={target.focus}
          read={read}
          names={(upstream) =>
            target.direction === 'ahead' ? [branch.name, upstream] : [upstream, branch.name]
          }
          onClose={close}
        />
      )}
    </span>
  )
}

// Match git_tracking::unique_commits. The last page may exceed GitGT's allowed skip.
const commitPageSize = 50
const maxCommitOffset = 10_000_000

function CommitPageControls({
  total,
  offset,
  ready,
  hasMore,
  onMove,
}: {
  total: number
  offset: number
  ready: boolean
  hasMore: boolean
  onMove: (offset: number) => void
}) {
  const t = useT()
  const { format } = new Intl.NumberFormat(currentLocale())
  const last = Math.floor((total - 1) / commitPageSize) * commitPageSize
  const range = `${format(offset + 1)}–${format(Math.min(offset + commitPageSize, total))} / ${format(total)}`
  const control = (label: string, target: number, next: boolean, edge = false) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-control hover:bg-hover focus-visible:bg-hover disabled:cursor-not-allowed disabled:text-muted/50 disabled:hover:bg-transparent"
      disabled={
        !ready ||
        target === offset ||
        target < 0 ||
        target > Math.min(last, maxCommitOffset) ||
        (next && !hasMore)
      }
      onClick={() => onMove(target)}
    >
      <span className={edge ? (next ? 'border-r' : 'border-l') : undefined}>
        <Icon name={next ? 'chevron-right' : 'chevron-left'} size={13} />
      </span>
    </button>
  )
  return (
    <div className="mx-3 flex shrink-0 items-center gap-1 border-b border-line-soft py-1 text-xs">
      {control(t('第一页'), 0, false, true)}
      {control(t('git.graph.previousPage'), offset - commitPageSize, false)}
      <span
        className="min-w-0 flex-1 truncate text-center tabular-nums"
        title={range}
        role="status"
      >
        {range}
      </span>
      {control(t('git.tracking.next'), offset + commitPageSize, true)}
      {control(t('最后一页'), last, true, true)}
    </div>
  )
}

export function GitCommitRangeMenu({
  root,
  names,
  anchor,
  focus,
  total,
  read,
  onJump,
  onClose,
}: Omit<Target, 'direction'> & {
  root: string
  total?: number
  names: (upstream: string) => [string, string]
  read: (
    id: string,
    offset: number,
    snapshot: string,
  ) => Promise<
    Pick<GitTrackingPage, 'hasMore' | 'commits'> &
      Partial<Pick<GitTrackingPage, 'upstream' | 'snapshot'>>
  >
  onJump?: () => void
  onClose: () => void
}) {
  const t = useT()
  const [cursor, setCursor] = useState({ offset: 0, snapshot: '', size: 0 })
  const result = useGitRead(
    useCallback((id: string) => read(id, cursor.offset, cursor.snapshot), [read, cursor]),
  )
  const page = result?.data,
    error = result?.error
  const items: MenuItem[] = []
  const paged = total !== undefined && total > commitPageSize
  const size = cursor.size || page?.commits.length || 0
  const move = (offset: number) => {
    setCursor({ offset, size, snapshot: page?.snapshot ?? cursor.snapshot })
  }
  let heading: string | undefined
  if (page || paged) {
    const [source, target] = names(page?.upstream ?? '')
    heading = t('git.tracking.exclusive', { source, target })
  }
  if (page) {
    if (!paged && cursor.offset)
      items.push({
        label: t('git.graph.previous'),
        keepOpen: true,
        onClick: () => move(cursor.offset - size),
      })
    for (const commit of page.commits) {
      items.push({
        label: commit.subject || shortSha(commit.sha),
        description: [shortSha(commit.sha), commit.author, absoluteTime(commit.time)]
          .filter(Boolean)
          .join(' · '),
        onClick: () => {
          onJump?.()
          jumpToGitCommit(root, commit.sha)
        },
      })
    }
    if (!paged && page.hasMore)
      items.push({
        label: t('git.tracking.next'),
        keepOpen: true,
        onClick: () => move(cursor.offset + size),
      })
  }
  if (error) {
    items.push({
      label: t('common.retry'),
      description: error,
      keepOpen: true,
      onClick: () => {
        setCursor(paged ? { ...cursor } : { offset: 0, snapshot: '', size: 0 })
      },
    })
  }
  if (!items.length)
    items.push({
      label: t(page ? 'git.graph.empty' : 'git.graph.loading'),
      disabled: true,
      onClick: () => {},
    })
  return (
    <ContextMenu
      key={paged ? cursor.offset : undefined}
      x={0}
      y={0}
      anchor={anchor}
      heading={heading}
      headerActions={
        paged && (
          <CommitPageControls
            total={total}
            offset={cursor.offset}
            ready={!!result}
            hasMore={page?.hasMore ?? false}
            onMove={move}
          />
        )
      }
      items={items}
      width={390}
      maxHeight={360}
      tooltipOnOverflowOnly
      focusFirstOnOpen={focus && !!(page || error)}
      onClose={onClose}
    />
  )
}
