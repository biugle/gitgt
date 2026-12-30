import { useCallback, useEffect, useState } from 'react'
import { currentLocale, useT, type TFunction } from '../i18n'
import { comparisonApi, type GitComparison, type GitComparisonPage } from '../lib/gitComparison'
import { jumpToGitCommit } from '../lib/gitGraphState'
import { ComparisonRail } from './ComparisonRail'
import { GitCommitRangeMenu } from './GitTrackingBadges'
import { Icon } from './Icon'
import type { useComparisonHistory } from './useComparisonHistory'

type Side = keyof GitComparison
export function ComparisonStats({ page }: { page: GitComparisonPage }) {
  const t = useT()
  return (
    <div className="flex shrink-0 items-center gap-2 tabular-nums">
      <span>{t('git.compare.files', { count: page.total })}</span>
      <span title={t('git.compare.stats')} className="flex gap-2">
        <span className="text-success">+{page.added}</span>
        <span className="text-danger">−{page.deleted}</span>
      </span>
    </div>
  )
}

export function comparisonLabel(pair: GitComparison, side: Side, t: TFunction) {
  const ref = pair[side]
  if (ref.kind === 'worktree') return t('diff.worktree')
  const other = pair[side === 'from' ? 'to' : 'from']
  if (ref.kind === 'commit')
    return other.kind === 'commit' &&
      other.name !== ref.name &&
      other.name.slice(0, 10) === ref.name.slice(0, 10)
      ? ref.name
      : ref.name.slice(0, 10)
  if (other.kind === 'worktree' || ref.name !== other.name || ref.kind === other.kind)
    return ref.name
  const kind =
    ref.kind === 'tag'
      ? t('git.graph.tagLabel')
      : t(ref.kind === 'local' ? 'git.repo.typeLocal' : 'git.repo.typeRemote')
  return kind + ' · ' + ref.name
}

const row =
  'inline-flex min-w-0 max-w-full items-center justify-center gap-1.5 rounded px-2 py-1 tabular-nums'
const action = row + ' text-accent hover:bg-hover disabled:opacity-40'
export function ComparisonOverview({
  root,
  pair,
  page,
  history,
  direction,
  busy,
  onClose,
}: {
  root: string
  pair: GitComparison
  page: GitComparisonPage
  history?: ReturnType<typeof useComparisonHistory>
  direction?: Record<Side, string>
  busy: boolean
  onClose: () => void
}) {
  const t = useT()
  const [range, setRange] = useState<{ side: Side; anchor: HTMLButtonElement } | null>(null)
  useEffect(() => {
    if (busy) setRange(null)
  }, [busy])
  const commits = useCallback(
    (id: string, offset: number) =>
      comparisonApi.commits(root, id, page.resolved, range!.side, offset),
    [root, page.resolved, range],
  )
  const from = direction?.from ?? comparisonLabel(pair, 'from', t),
    to = direction?.to ?? comparisonLabel(pair, 'to', t)
  const names = (side: Side): [string, string] => (side === 'from' ? [from, to] : [to, from])
  const summary = history?.data
  const counts = direction ? page : summary
  const count = (side: Side) => (side === 'from' ? counts?.fromOnly : counts?.toOnly) ?? 0
  const endpoint = (side: Side) => {
    const [source, target] = names(side)
    const n = count(side)
    const number = n.toLocaleString(currentLocale())
    const text = direction
      ? source + (n ? ' · ' + number : '')
      : n === 0
        ? t(side === 'from' ? '左侧都在右侧' : '右侧都在左侧')
        : t(side === 'from' ? '仅左侧提交数' : '仅右侧提交数', { count: number })
    const ref = page.resolved[side]
    const full = direction && ref.kind === 'commit' ? ref.name : text
    const content = (
      <span className={direction ? 'truncate font-mono' : 'git-label-two'} title={full}>
        {text}
      </span>
    )
    if (!n) return <span className={row + ' text-muted'}>{content}</span>
    const label = t('git.tracking.exclusive', { source, target })
    return (
      <button
        className={action}
        aria-label={label}
        aria-description={text}
        title={label}
        aria-haspopup="menu"
        aria-expanded={range?.side === side}
        disabled={busy}
        onClick={(event) =>
          setRange(range?.side === side ? null : { side, anchor: event.currentTarget })
        }
      >
        {content}
        {!direction && <Icon name="chevron-down" size={11} />}
      </button>
    )
  }
  const menu = !busy && range && (
    <GitCommitRangeMenu
      key={range.side}
      root={root}
      read={commits}
      total={count(range.side)}
      names={() => names(range.side)}
      anchor={range.anchor}
      focus
      onClose={() => {
        range.anchor.focus({ preventScroll: true })
        setRange(null)
      }}
      onJump={onClose}
    />
  )
  if (direction)
    return (
      <div className="git-motion-enter flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-2">
        <ComparisonStats page={page} />
        <div className="flex min-w-0 items-center gap-1">
          {endpoint('from')}
          <span className="text-muted">→</span>
          {endpoint('to')}
        </div>
        {menu}
      </div>
    )

  const base = page.mergeBase ?? summary?.commonBase
  const same = summary?.fromOnly === 0 && summary.toOnly === 0
  const commonLabel = t(same ? '两侧相同提交' : 'git.compare.common')
  const jumpLabel = t('git.graph.jump') + ' · ' + base
  const reason =
    summary?.baseIssue === 'multiple'
      ? t('历史多个交点')
      : summary?.baseIssue === 'shallow'
        ? t('浅克隆交点未知')
        : t('历史没有交点')
  const common = base ? (
    <button
      className={action}
      title={jumpLabel}
      aria-label={jumpLabel}
      onClick={() => {
        onClose()
        jumpToGitCommit(root, base)
      }}
    >
      <span className="git-label-two text-muted" title={commonLabel}>
        {commonLabel}
      </span>
      <bdi className="font-mono" title={base}>
        {base.slice(0, 8)}
      </bdi>
      <Icon name="locate" size={13} />
    </button>
  ) : (
    <span className={row + ' text-muted'} title={reason}>
      {reason}
    </span>
  )
  const worktree = pair.from.kind === 'worktree' || pair.to.kind === 'worktree'
  const scope = page.mergeBase
    ? t('分支审查文件范围', { name: to, base: page.mergeBase.slice(0, 8) })
    : t('对比文件范围', { from, to })

  return (
    <div className="flex min-w-0 shrink-0 flex-col gap-2" dir="ltr">
      {!worktree &&
        (summary ? (
          same ? (
            <div className="text-center">{common}</div>
          ) : (
            <div>
              <div className="grid grid-cols-3 items-center justify-items-center">
                {endpoint('from')}
                {common}
                {endpoint('to')}
              </div>
              {base && (
                <ComparisonRail
                  shape={summary.fromOnly === 0 ? 'right' : summary.toOnly === 0 ? 'left' : 'fork'}
                  review={!!page.mergeBase}
                />
              )}
            </div>
          )
        ) : history?.error ? (
          <div role="status" className="flex min-w-0 items-center justify-center gap-2">
            <span className="truncate text-danger" title={history.error}>
              {history.error}
            </span>
            <button className={action} onClick={history.refresh}>
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <span
            role="status"
            className="git-motion-pending flex h-12 items-center justify-center text-muted"
          >
            {t('统计对比提交')}
          </span>
        ))}
      {!same && (
        <span className="min-w-0 truncate text-muted" title={scope}>
          {scope}
        </span>
      )}
      {menu}
    </div>
  )
}
