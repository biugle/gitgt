import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { formatTimestamp } from '../../../shared/date-format'
import { sanitizeGitText } from '../../../lib/redact'
import { useLocale, useT } from '../i18n'
import { comparisonApi, comparisonPageSize, type GitComparison } from '../lib/gitComparison'
import { rescueApi, rescuePageSize, type RescueEntry, type RescueSource } from '../lib/gitRescue'
import { api, errorText, type GitBranch, type GitStatus } from '../lib/ipc'
import { useGitRead } from '../lib/useGitRead'
import { branchMutation, useGit } from '../store/git'
import { ComparisonResult, useComparisonView } from './GitComparisonDialog'
import { useDialogNotice } from './useDialogNotice'
import { GitToolDialog } from './GitToolDialog'
import { Icon } from './Icon'
import { Picker } from './Picker'
import { compactFilterPicker, compactInput, settingsButton } from './SettingsControls'

const actions: Record<RescueEntry['action'], string> = {
  beforeReset: '重置前',
  beforeCheckout: '切换前',
  beforeRebase: '变基前',
  beforeAmend: '修改提交前',
  amend: 'git.amendCommit',
  checkout: 'git.checkoutBranch',
  commit: 'git.commit',
  reset: 'git.graph.resetLabel',
  merge: '合并记录',
  rebase: '变基记录',
  other: 'git.commandHistory.other',
  saved: 'GitGT 恢复点',
}

const short = (sha: string) => sha.slice(0, 9)
const initialCursor = { offset: 0, snapshot: '' }

function Pager({
  offset,
  count,
  hasMore,
  onPage,
  size,
  disabled,
}: {
  offset: number
  count: number
  size: number
  hasMore: boolean
  onPage: (offset: number) => void
  disabled: boolean
}) {
  const t = useT()
  if (!hasMore && !offset) return null
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1 text-muted tabular-nums">
      {count > 0 && (
        <span>
          {offset + 1}–{offset + count}
        </span>
      )}
      {([false, true] as const).map((next) => {
        const label = t(next ? 'git.tracking.next' : 'git.graph.previousPage')
        return (
          <button
            key={label}
            title={label}
            aria-label={label}
            disabled={disabled || (next ? !hasMore : !offset)}
            className="flex h-7 w-7 items-center justify-center rounded hover:bg-hover disabled:opacity-40"
            onClick={() => onPage(offset + (next ? size : -size))}
          >
            <Icon name={next ? 'chevron-right' : 'chevron-left'} size={13} />
          </button>
        )
      })}
    </div>
  )
}

export default function GitRescueDialog({
  root,
  status,
  branches,
  onClose,
}: {
  root: string
  status: GitStatus
  branches: GitBranch[]
  onClose: () => void
}) {
  const t = useT(),
    locale = useLocale()
  const heading = useId()
  const busy = useGit((s) => Boolean(s.busy))
  const [query, setQuery] = useState<{ source: RescueSource; offset: number }>({
    source: { kind: 'head' },
    offset: 0,
  })
  const [selected, setSelected] = useState<number>()
  const [cursor, setCursor] = useState(initialCursor)
  const fileView = useComparisonView()
  const [name, setName] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState(false)
  const closeButton = useRef<HTMLButtonElement>(null)
  const startButton = useRef<HTMLButtonElement>(null)
  const editing = name !== undefined
  const wasEditing = useRef(false)
  // Removing a focused draft input leaves Escape and Tab outside the modal in WebKit.
  useLayoutEffect(() => {
    if (busy) return
    if (wasEditing.current && !editing) {
      const target = created ? closeButton : startButton
      target.current?.focus({ preventScroll: true })
    }
    wasEditing.current = editing
  }, [editing, busy, created])
  const { source, offset } = query
  const activeBranch =
    source.kind === 'head'
      ? (branches.find((branch) => branch.current)?.name ?? branches[0]?.name)
      : source.name
  const records = useGitRead(
    useCallback(
      (id: string) => rescueApi.page(root, id, query.source, query.offset),
      [root, query],
    ),
  )
  const entries = records?.data?.entries ?? []
  const picked =
    selected ??
    Math.max(
      0,
      entries.findIndex((item) => item.sha !== status.head),
    )
  const entry = entries[picked]
  const sha = entry?.sha
  const pair = useMemo<GitComparison>(
    () => ({
      from: { kind: 'commit', name: status.head },
      to: { kind: 'commit', name: sha },
    }),
    [status.head, sha],
  )
  const read = useCallback(
    (id: string) => comparisonApi.files(root, id, pair, cursor.offset, cursor.snapshot),
    [root, pair, cursor],
  )
  const preview = useGitRead(sha && sha !== status.head ? read : null, 80)
  const select = (index?: number) => {
    setSelected(index)
    setCursor(initialCursor)
    setName(undefined)
    dismissNotice()
    setCreated(false)
  }
  const change = (source: RescueSource, offset = 0) => {
    select()
    setQuery({ source, offset })
  }
  const validation =
    name === undefined
      ? ''
      : !name.trim() || name.includes('@{')
        ? t('error.git.invalidBranch')
        : branches.some((item) => item.name === name.trim())
          ? t('error.git.branchExists')
          : ''
  const message = validation || (status.operation ? t('请先完成当前操作再创建分支') : '')
  const { notice, showNotice, dismissNotice } = useDialogNotice(
    root,
    message
      ? { message, kind: 'error' }
      : creating
        ? { message: t('git.createBranch') + '…', kind: 'info' }
        : undefined,
  )
  const allowed = !!preview?.data && !status.operation && !busy && !creating && !created
  const create = async () => {
    if (!allowed || !name || validation) return
    const branch = name.trim()
    dismissNotice()
    setCreating(true)
    const ok = await branchMutation(
      root,
      'branch',
      () =>
        api.gitHistoryAction(root, {
          action: 'branch',
          sha,
          expectedHead: status.head,
          name: branch,
          checkout: false,
        }),
      true,
      true,
      (reason) =>
        showNotice(sanitizeGitText(errorText(reason)) || t('common.unknownError'), 'error'),
    )
    setCreating(false)
    if (ok) {
      setName(undefined)
      setCreated(true)
      showNotice(t('已创建本地分支并保留当前改动', { branch, sha: short(sha) }), 'success')
    }
  }
  return (
    <GitToolDialog
      title={t('找回旧提交')}
      headerNotice={notice}
      closeButtonRef={closeButton}
      onClose={onClose}
      busy={busy}
      fill
      wide
      scroll={false}
      footer={
        <>
          {created ? null : editing ? (
            <>
              <label className="mr-auto flex min-w-0 flex-1 items-center gap-2 text-xs">
                <span className="shrink-0">{t('git.newBranchName')}</span>
                <input
                  autoFocus
                  className={compactInput}
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={name}
                  disabled={busy}
                  aria-invalid={!!validation}
                  onChange={(e) => {
                    setName(e.target.value)
                    dismissNotice()
                  }}
                />
              </label>
              <button
                className={settingsButton}
                disabled={busy}
                onClick={() => {
                  setName(undefined)
                  dismissNotice()
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                className={`${settingsButton} git-button-primary`}
                disabled={!allowed || !!validation}
                onClick={() => void create()}
              >
                {t('仅创建，不切换')}
              </button>
            </>
          ) : (
            <button
              ref={startButton}
              className={`${settingsButton} git-button-primary`}
              disabled={!allowed}
              onClick={() => setName(`recover/${short(sha)}`)}
            >
              {t('从此提交新建分支')}
            </button>
          )}
        </>
      }
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Picker
          className={compactFilterPicker}
          hideLabel
          label={t('记录来源')}
          value={source.kind}
          disabled={busy}
          options={[
            { id: 'head', label: t('当前工作树 HEAD') },
            ...(activeBranch
              ? [
                  { id: 'branch', label: t('git.repo.localBranch') },
                  { id: 'saved', label: t('GitGT 恢复点') },
                ]
              : []),
          ]}
          onPick={(kind) => {
            if (kind === 'head') change({ kind })
            else if (activeBranch && (kind === 'branch' || kind === 'saved'))
              change({ kind, name: activeBranch })
          }}
        />
        {source.kind !== 'head' && (
          <Picker
            className={compactFilterPicker}
            searchable
            hideLabel
            label={t('git.repo.localBranch')}
            value={source.name}
            disabled={busy}
            options={() => branches.map(({ name }) => ({ id: name, label: name }))}
            onPick={(name) => change({ ...source, name })}
          />
        )}
        <button
          disabled={busy}
          aria-label={t('git.refreshTip')}
          title={t('git.refreshTip')}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-hover"
          onClick={() => {
            change(source)
            void useGit.getState().refresh(root, true, false)
          }}
        >
          <Icon name="refresh" size={14} />
        </button>
        <span
          className="ml-auto min-w-0 flex-1 truncate text-right text-muted"
          title={status.branch}
        >
          {status.branch}
        </span>
        <span className="font-mono" title={status.head}>
          {short(status.head)}
        </span>
        <span className="text-muted">
          {t('git.section.staged')} {status.staged.length} · {t('git.section.changes')}{' '}
          {status.changes.length + status.untracked.length}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex min-h-0 w-[28%] shrink-0 flex-col overflow-hidden rounded border border-line">
          <div className="min-h-0 flex-1 overflow-y-auto p-1" key={JSON.stringify(query)}>
            {!records ? (
              <p role="status" className="git-motion-pending p-2 text-muted">
                {t('git.loading')}
              </p>
            ) : records.error ? (
              <p role="alert" className="break-words p-2 text-danger">
                {records.error}
              </p>
            ) : !entries.length ? (
              <p role="status" className="p-2 text-muted">
                {t('没有可找回的提交记录')}
              </p>
            ) : (
              entries.map((item, i) => {
                const label = t(actions[item.action])
                const time = item.time === null ? '' : formatTimestamp(item.time * 1000, locale)
                const movement = item.after ? `${item.sha} → ${item.after}` : item.sha
                const title = [label, time, item.subject, movement].filter(Boolean).join(' · ')
                return (
                  <button
                    key={i}
                    disabled={busy}
                    aria-pressed={picked === i}
                    title={title}
                    className={`flex w-full flex-col gap-0.5 rounded px-2 py-1.5 text-left ${picked === i ? 'bg-active' : 'hover:bg-hover'}`}
                    onClick={() => i !== picked && select(i)}
                  >
                    <span className="flex w-full items-center gap-2">
                      <span className="truncate font-medium text-accent" title={label}>
                        {label}
                      </span>
                      <span className="ml-auto font-mono text-muted" title={movement}>
                        {short(item.sha)}
                      </span>
                    </span>
                    <span className="w-full truncate" title={item.subject}>
                      {item.subject}
                    </span>
                    {time && (
                      <span className="w-full truncate text-muted" title={time}>
                        {time}
                      </span>
                    )}
                  </button>
                )
              })
            )}
          </div>
          <Pager
            offset={offset}
            count={entries.length}
            size={rescuePageSize}
            hasMore={!!records?.data?.hasMore}
            disabled={busy || !records}
            onPage={(value) => change(source, value)}
          />
        </div>
        <section
          aria-labelledby={entry ? heading : undefined}
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
        >
          {entry && (
            <>
              <div className="flex min-h-8 min-w-0 shrink-0 items-center gap-2">
                <h3
                  id={heading}
                  className="min-w-0 flex-1 select-text truncate py-1 text-sm font-semibold leading-relaxed"
                  title={entry.subject || sha}
                >
                  {entry.subject || short(sha)}
                </h3>
                <Pager
                  offset={cursor.offset}
                  count={preview?.data?.files.length ?? 0}
                  size={comparisonPageSize}
                  hasMore={!!preview?.data?.hasMore}
                  disabled={busy || !preview}
                  onPage={(value) =>
                    setCursor(
                      preview?.data
                        ? { offset: value, snapshot: preview.data.snapshot }
                        : initialCursor,
                    )
                  }
                />
              </div>
              {sha === status.head ? (
                <p className="text-muted">{t('当前提交')}</p>
              ) : preview?.data ? (
                <ComparisonResult
                  busy={busy}
                  fileView={fileView}
                  root={root}
                  pair={pair}
                  page={preview.data}
                  direction={{ from: 'HEAD', to: short(sha) }}
                  onClose={onClose}
                />
              ) : preview?.error ? (
                <p role="alert" className="overflow-auto break-words text-danger">
                  {preview.error}
                </p>
              ) : (
                <p role="status" className="git-motion-pending text-muted">
                  {t('diff.loading')}
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </GitToolDialog>
  )
}
