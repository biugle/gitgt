import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { translate } from '../../i18n'
import { currentNoticeAction, notify } from '../../shared/notice'
import { formatTimestamp } from '../../shared/date-format'
import { Icon, type IconName } from '../git/components/Icon'
import { compactInput, settingsButton } from '../git/components/SettingsControls'
import { currentLocale, t } from '../git/i18n'
import { hosted, hostedError } from './api'
import { label } from './labels'
import type { Account, ReadRepo, RepositoryInfo, Query, Ref, Pull, Results } from './model'

export type View = 'history' | 'branches' | 'tags' | 'pulls' | 'issues'
export type Branch = Pick<Ref, 'name' | 'sha'> & { tag?: boolean; all?: boolean }
export type Form =
  | { action: 'createTag' | 'createBranch'; base?: Branch }
  | { action: 'deleteTag' | 'deleteBranch'; ref: Ref }
  | { action: 'compare' | 'mergeBranch' | 'createPull'; source?: Branch }
  | { action: 'close' | 'reopen' | 'merge' | 'approve' | 'comment'; pull: Pull }

export type Options = {
  account: Account
  repo: ReadRepo
  paused?: boolean
  publicIssues?: boolean
  version: number
  denied: (why: string) => void
}
type Context = Options & {
  info: RepositoryInfo
  history: (ref: Branch) => void
  edit: (form: Form) => void
  done: (pull?: Pull) => void
  open: (web: string) => void
  archive: (sha: string) => void
  exporting: boolean
}
export const Scope = createContext<Context | null>(null)
export function useRemote() {
  const remote = useContext(Scope)
  if (!remote) throw new Error('Missing hosted repository')
  return remote
}

export const date = (value: string) => formatTimestamp(Date.parse(value), currentLocale())
export const shaLabel = (value: string) => value.slice(0, 9)
export const fullSha = (value: string) => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value)
export const lostAuthorization = (reason: unknown) => reason === 'auth' || reason === 'credential'

type Read =
  'blame' | 'repo' | View | 'commit' | 'compare' | 'pull' | 'changes' | 'issue' | 'issueComments'
type Snapshot<T> = {
  version: number
  key: string
  stamp: string
  data?: T
  error?: string
  time?: Date
}
export function useRead<K extends Read>(
  ctx: Options,
  op: K,
  params: Omit<Query, 'account' | 'repo'> | null = {},
  dialog = false,
) {
  const query =
    params && ctx.publicIssues && ['issues', 'issue', 'issueComments'].includes(op)
      ? { ...params, publicIssues: true }
      : params
  return useSnapshot<Results[K]>(ctx, op, query, dialog, (signal) =>
    hosted(op, { account: ctx.account, repo: ctx.repo, ...query }, signal),
  )
}

export function useSnapshot<T>(
  ctx: Options,
  op: Read,
  params: object | null,
  dialog: boolean,
  load: (signal: AbortSignal, previous?: T) => Promise<T>,
) {
  const [snapshot, set] = useState<Snapshot<T>>()
  const [retry, again] = useState(0)
  const { account, repo, version, denied, paused } = ctx
  const key = JSON.stringify([op, params, account, repo.id, repo.path, repo.publicRead])
  const stamp = JSON.stringify([key, version, retry])
  const shown = snapshot?.key === key ? snapshot : undefined
  const waiting = params !== null && (paused || snapshot?.stamp !== stamp)
  useEffect(() => {
    if (params === null) {
      set(undefined)
      return
    }
    if (paused || shown?.stamp === stamp) return
    // Only the previous copy of the very same selection can survive a refresh.
    set((old) => (old?.key === key ? old : undefined))
    const job = new AbortController()
    const locale = currentLocale()
    const clear =
      dialog || currentNoticeAction() ? undefined : notify(translate(locale, '正在读取'), 'loading')
    let clearError: (() => void) | undefined
    void load(job.signal, shown?.version === version ? shown.data : undefined)
      .then(
        (data) => {
          if (!job.signal.aborted) set({ key, stamp, data, version, time: new Date() })
        },
        (reason) => {
          if (job.signal.aborted) return
          const error = hostedError(reason, locale)
          const lostAuth = lostAuthorization(reason)
          const inaccessible = lostAuth || ['denied', 'missing', 'stale'].includes(reason)
          set((old) => ({
            key,
            stamp,
            version: old?.version ?? version,
            error,
            ...(old?.key === key && !inaccessible ? { data: old.data, time: old.time } : {}),
          }))
          if (!dialog) clearError = notify(error, 'error')
          if (lostAuth || (reason === 'denied' && op === 'repo')) denied(error)
        },
      )
      .finally(() => clear?.())
    return () => {
      clear?.()
      clearError?.()
      job.abort()
    }
  }, [stamp, paused])
  return {
    version: shown?.version ?? version,
    data: shown?.data,
    time: shown?.time,
    waiting,
    error: waiting ? undefined : shown?.error,
    retry: () => again((n) => n + 1),
  }
}

export function Button({
  children,
  icon,
  onClick,
  disabled,
  tone,
  title,
}: {
  children: string
  icon?: IconName
  onClick: () => void
  disabled?: boolean
  tone?: 'primary' | 'danger' | 'link' | 'warn' | 'plain'
  title?: string
}) {
  const style =
    tone === 'plain'
      ? 'host-link'
      : tone === 'link'
        ? 'host-link text-accent'
        : tone === 'warn'
          ? 'host-link text-danger'
          : settingsButton + (tone ? ' git-button-' + tone : '')
  return (
    <button
      type="button"
      className={style + ' gap-1.5'}
      onClick={onClick}
      disabled={disabled}
      title={title ?? children}
    >
      {icon && <Icon name={icon} size={15} className="shrink-0" />}
      <span className="truncate" dir="auto">
        {children}
      </span>
    </button>
  )
}
export function Tool({
  name,
  title,
  disabled,
  run,
}: {
  name: IconName
  title: string
  disabled?: boolean
  run: (anchor: HTMLButtonElement) => void
}) {
  return (
    <button
      className="host-link"
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={(e) => run(e.currentTarget)}
    >
      <Icon name={name} size={15} />
    </button>
  )
}

export function Pager({
  page,
  more,
  set,
  footer = false,
  waiting = false,
}: {
  page: number
  more?: boolean
  set: (n: number) => void
  footer?: boolean
  waiting?: boolean
}) {
  if (page === 1 && !more) return null
  return (
    <div
      className={
        'flex shrink-0 items-center gap-1 text-xs text-muted ' +
        (footer ? 'h-7 justify-end border-t border-line-soft px-2' : '')
      }
    >
      <Tool
        name="chevron-left"
        title={t('git.graph.previousPage')}
        disabled={waiting || page <= 1}
        run={() => set(page - 1)}
      />
      <span aria-current="page" className="min-w-[2ch] text-center tabular-nums">
        {page}
      </span>
      <Tool
        name="chevron-right"
        title={t('git.tracking.next')}
        disabled={waiting || !more}
        run={() => set(page + 1)}
      />
    </div>
  )
}
export function Search({
  value,
  set,
  title = label('本页搜索'),
  disabled,
}: {
  value: string
  set: (s: string) => void
  title?: string
  disabled?: boolean
}) {
  return (
    <input
      type="search"
      className={compactInput + ' max-w-[210px]'}
      style={{ width: 'min(16vw,210px)' }}
      value={value}
      disabled={disabled}
      onChange={(e) => set(e.target.value)}
      placeholder={title}
      aria-label={title}
    />
  )
}
export function matches(term: string, ...values: string[]) {
  const query = term.trim().toLocaleLowerCase()
  return !query || values.some((value) => value.toLocaleLowerCase().includes(query))
}
export function Empty({
  state,
  children,
}: {
  state: { error?: string; waiting: boolean; retry: () => void }
  children?: ReactNode
}) {
  return (
    <div className="flex flex-1 items-center justify-center gap-2 p-3 text-muted">
      {state.waiting ? (
        <span
          className="git-graph-filter-spinner"
          aria-label={translate(currentLocale(), '正在读取')}
        />
      ) : state.error ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span role="alert" className="text-danger break-words">
            {state.error}
          </span>
          <Button onClick={state.retry}>{t('common.retry')}</Button>
        </div>
      ) : (
        (children ?? label('本页为空'))
      )}
    </div>
  )
}
