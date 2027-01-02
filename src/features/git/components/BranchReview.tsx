import { useState } from 'react'
import type { BranchReviewRow, GitCleanupPreview } from '../lib/ipc'
import { useUi } from '../store/ui'
import { useT } from '../i18n'
import { GitToolDialog } from './GitToolDialog'
import { Picker } from './Picker'
import { Checkbox } from './Checkbox'
import { settingsButton, settingsInput } from './SettingsControls'

type Props = {
  onBase: (ref: string) => void
  root: string
  title: string
  preview: GitCleanupPreview | null
  loading: boolean
  busy: boolean
  onClose: () => void
  execute: (selected: string[], force: boolean, deleteRemote: boolean) => Promise<void>
}

const columns =
  'grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_7rem_5.5rem] items-center gap-3 px-3 '
const filters = ['git.repo.filterAll', '已合并分支', '未合并分支', 'git.cleanup.protected'] as const

export function BranchReview({
  onBase,
  root,
  title,
  preview,
  loading,
  busy,
  onClose,
  execute,
}: Props) {
  const t = useT()
  const [query, search] = useState('')
  const [filter, choose] = useState<(typeof filters)[number]>(filters[0])
  const [selected, select] = useState(new Set<string>())
  const [remote, setRemote] = useState(false)
  const [limit, setLimit] = useState(100)
  const rows = preview?.branches ?? []
  const current = preview?.mergeBase || 'HEAD'
  const target = preview?.baseRef || ''
  const base = target.replace(/^refs\/(heads|remotes)\//, '') || current
  function sync(row: BranchReviewRow) {
    if (!row.upstream) return t('未设置上游')
    if (row.gone) return t('上游不存在')
    return (
      [row.ahead && t('领先上游') + ' ' + row.ahead, row.behind && t('落后上游') + ' ' + row.behind]
        .filter(Boolean)
        .join(' · ') || t('已同步')
    )
  }
  const needle = query.trim().toLowerCase()
  const matches = rows.filter(
    (row) =>
      (filter === filters[0] || state(row) === filter) &&
      (!needle ||
        [row.name, row.tip, row.upstream].some((value) => value.toLowerCase().includes(needle))),
  )
  function state(row: BranchReviewRow) {
    return row.protected ? 'git.cleanup.protected' : row.merged ? '已合并分支' : '未合并分支'
  }
  const eligible = matches.filter((row) => !row.protected)
  const marked = eligible.filter((row) => selected.has(row.name)).length
  function toggle(items: BranchReviewRow[], checked: boolean) {
    setRemote(false)
    const next = new Set(selected)
    for (const row of items) {
      if (checked) next.add(row.name)
      else next.delete(row.name)
    }
    select(next)
  }
  const selection = rows.filter((row) => selected.has(row.name))
  const merged = selection.filter((row) => row.merged)
  const hasUnmerged = merged.length < selection.length
  function targets(items: BranchReviewRow[]) {
    return [...new Set(items.flatMap((row) => (row.remote ? [row.remote] : [])))]
  }
  const destinations = targets(selection)
  const remoteLabel = t('git.repo.deleteRemoteBranches')
  const confirm = useUi.getState().confirm
  const submit = async (force: boolean) => {
    const items = force ? selection : merged
    if (!items.length || busy || loading) return
    const names = items.map((row) => row.name)
    const upstreams = remote ? targets(items) : []
    const deleteRemote = upstreams.length > 0
    const action = t(force ? 'git.forceDeleteBranch' : 'git.deleteBranch')
    if (
      await confirm({
        title: action,
        message: [
          t('合并基准') + ' · ' + base,
          force && t('git.repo.forceDelete'),
          deleteRemote ? remoteLabel : t('git.repo.keepRemoteBranches'),
        ]
          .filter(Boolean)
          .join('\n'),
        details: [
          ...names,
          ...(deleteRemote
            ? upstreams.map((label) => ({
                label: t('git.repo.remoteBranch') + ' · ' + label,
                tone: 'remote' as const,
              }))
            : []),
        ],
        confirmText: action,
        danger: true,
      })
    ) {
      setRemote(false)
      await execute(names, force, deleteRemote)
    }
  }
  return (
    <GitToolDialog
      title={title}
      onClose={onClose}
      busy={busy}
      size="review"
      scroll={false}
      footer={
        <>
          <button
            disabled={!hasUnmerged || busy || loading}
            className={settingsButton + ' git-button-danger'}
            onClick={() => void submit(true)}
          >
            {t('git.forceDeleteBranch')} ({selection.length})
          </button>
          <label className="mr-auto flex cursor-pointer items-center gap-2 text-xs font-medium text-danger">
            <Checkbox
              label={remoteLabel}
              checked={remote}
              disabled={busy || !destinations.length}
              onChange={async (checked) => {
                setRemote(
                  checked &&
                    (await confirm({
                      title: remoteLabel,
                      message: t('git.repo.deleteConfirm', {
                        count: String(destinations.length),
                        names: '',
                      }).trim(),
                      details: destinations,
                      danger: true,
                    })),
                )
              }}
            />
            {remoteLabel}
          </label>
          <button
            disabled={!merged.length || busy || loading}
            className={settingsButton + ' text-danger'}
            onClick={() => void submit(false)}
          >
            {t('git.deleteBranch')} ({merged.length})
          </button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-[1_1_16rem] truncate font-semibold text-accent" title={root}>
          {root}
        </span>
        <Picker
          label={t('合并基准')}
          align="end"
          minMenuWidth={360}
          maxMenuWidth={560}
          searchable
          selectedFirst
          value={target}
          valueLabel={base}
          disabled={loading || busy}
          onPick={(ref) => {
            if (ref === target) return
            setRemote(false)
            select(new Set())
            setLimit(100)
            onBase(ref)
          }}
          className="ml-auto flex h-8 min-w-0 max-w-full items-center gap-2 rounded border border-line bg-bg px-2 hover:bg-hover sm:max-w-[55%]"
          valueClassName="font-semibold text-accent"
          options={() => [
            { id: '', label: current, description: t('git.graph.current') },
            ...rows
              .filter((row) => row.name !== current)
              .map((row) => ({
                id: 'refs/heads/' + row.name,
                label: row.name,
                description: t('git.repo.localBranch'),
              })),
            ...(preview?.remoteBases ?? []).map((name) => ({
              id: 'refs/remotes/' + name,
              label: name,
              description: t('git.repo.remoteBranch'),
            })),
          ]}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          className={settingsInput + ' min-w-0 flex-1'}
          type="search"
          placeholder={t('筛选本地分支')}
          aria-label={t('筛选本地分支')}
          value={query}
          onChange={(e) => {
            search(e.target.value)
            setLimit(100)
          }}
        />
        {filters.map((key) => (
          <button
            key={key}
            className={settingsButton + (filter === key ? ' text-accent bg-hover' : '')}
            aria-pressed={filter === key}
            onClick={() => {
              choose(key)
              setLimit(100)
            }}
          >
            {t(key)}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded border border-line">
        <div
          className={
            columns +
            'sticky top-0 z-10 border-b border-line bg-panel py-1.5 font-medium text-muted'
          }
        >
          <label className="flex min-w-0 cursor-pointer items-center gap-2.5">
            <Checkbox
              label={t('git.repo.selectAll')}
              checked={marked && marked < eligible.length ? 'mixed' : marked > 0}
              disabled={busy || loading || !eligible.length}
              onChange={(checked) => toggle(eligible, checked)}
            />
            <span className="truncate">
              {t('全选')} · {matches.length} / {rows.length}
            </span>
          </label>
          <span className="truncate">{t('上游分支')}</span>
          <span className="text-center">{t('合并状态')}</span>
          <span className="text-right">{t('git.graph.commitDate')}</span>
        </div>
        {loading ? (
          <p role="status" className="p-3">
            {t('diff.loading')}
          </p>
        ) : !matches.length ? (
          <p className="p-3 text-muted">{t('无匹配分支')}</p>
        ) : (
          matches.slice(0, limit).map((row) => (
            <label
              key={row.name}
              className={
                columns +
                'border-b border-line py-2 hover:bg-hover ' +
                (selected.has(row.name) ? 'bg-accent/5 ' : '') +
                (!row.protected ? 'cursor-pointer' : 'cursor-not-allowed')
              }
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Checkbox
                  checked={selected.has(row.name)}
                  label={row.name}
                  disabled={busy || row.protected}
                  onChange={(checked) => toggle([row], checked)}
                />

                <span className="min-w-0">
                  <span className="block truncate font-semibold" title={row.name}>
                    {row.name}
                  </span>
                  <span className="block truncate font-mono text-muted" title={row.tip}>
                    {row.tip.slice(0, 8)}
                  </span>
                </span>
              </span>
              <span className="min-w-0">
                {row.upstream ? (
                  <span className="block truncate font-medium" title={row.upstream}>
                    {row.upstream}
                  </span>
                ) : null}
                <span
                  className={
                    'block whitespace-normal tabular-nums ' +
                    (row.upstream && (row.ahead || row.behind || row.gone)
                      ? 'text-warning'
                      : 'text-muted')
                  }
                  title={sync(row)}
                >
                  {sync(row)}
                </span>
              </span>
              <span
                className={
                  'justify-self-center max-w-full truncate rounded px-2 py-1 ' +
                  (row.name === current
                    ? 'bg-accent/10 text-accent'
                    : row.merged
                      ? 'text-success bg-success/10'
                      : 'text-muted bg-hover')
                }
                title={t(state(row))}
              >
                {row.name === current ? t('git.graph.current') : t(state(row))}
              </span>
              <time className="text-right tabular-nums text-muted">{row.date}</time>
            </label>
          ))
        )}
        {matches.length > limit ? (
          <button className={settingsButton + ' m-2'} onClick={() => setLimit(limit + 100)}>
            {t('git.tracking.next')}
          </button>
        ) : null}
      </div>
      {hasUnmerged ? <p className="text-danger">{t('git.repo.forceDelete')}</p> : null}
    </GitToolDialog>
  )
}
