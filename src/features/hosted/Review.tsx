import { Picker } from '../git/components/Picker'
import { useEffect, useState, type ReactNode } from 'react'
import { SettingsChoices, settingsPicker } from '../git/components/SettingsControls'
import { Icon } from '../git/components/Icon'
import { t } from '../git/i18n'
import { Diff } from './History'
import { label } from './labels'
import type { Issue, Pull, Query } from './model'
import {
  Scope,
  Button,
  Pager,
  Empty,
  Search,
  date,
  fullSha,
  matches,
  shaLabel,
  useRead,
  useRemote,
} from './shared'

export function Review({ issues, focus }: { issues: boolean; focus?: string }) {
  const remote = useRemote()
  const { info, repo } = remote
  const [choice, choose] = useState<string>()
  const parent = info.parent
  if (!issues || !parent) return <Tickets issues={issues} focus={focus} />
  const useParent = choice ? choice === parent.id : info.preferParentIssues
  const selected = useParent ? parent : repo
  const source = (
    <Picker
      label="Issues"
      hideLabel
      value={selected.id}
      onPick={choose}
      maxMenuWidth={Infinity}
      className={settingsPicker + ' max-w-[45%]'}
      options={[
        { id: repo.id, label: label('当前仓库') + ' · ' + repo.path },
        { id: parent.id, label: label('上游仓库') + ' · ' + parent.path },
      ]}
    />
  )
  // Restrict the alternate repository to the read-only Issues subtree.
  return (
    <Scope.Provider
      value={{ ...remote, repo: selected, publicIssues: useParent && info.publicParentIssues }}
    >
      <Tickets key={selected.id} issues source={source} />
    </Scope.Provider>
  )
}

function Tickets({
  issues,
  focus,
  source,
}: {
  issues: boolean
  focus?: string
  source?: ReactNode
}) {
  const remote = useRemote()
  const { account, info, edit } = remote
  const [{ filter, openVersion }, apply] = useState<{
    filter: NonNullable<Query['filter']>
    openVersion?: number
  }>({ filter: 'open' })
  const [page, move] = useState(1)
  const [query, search] = useState('')
  const [choice, select] = useState('')
  const [pinned, pin] = useState(focus)
  // GitHub's creator query is a subset of open Issues. Keep the same snapshot
  // only when it already includes every page, until the next sync.
  const localMine = filter === 'mine' && openVersion === remote.version
  const response = useRead(remote, issues ? 'issues' : 'pulls', {
    filter: localMine ? 'open' : filter,
    page,
  })
  const login = account.login.toLowerCase()
  const completeOpenList =
    issues &&
    account.provider === 'github' &&
    login !== '' &&
    (filter === 'open' || localMine) &&
    page === 1 &&
    !response.waiting &&
    !response.error &&
    response.version === remote.version &&
    response.data?.more === false
  const visible = response.data?.items.filter(
    (item) =>
      (!localMine || item.author.toLowerCase() === login) &&
      matches(query, item.title, item.author, '#' + item.number),
  )
  const selected = visible?.find((item) => item.number === (pinned || choice)) ?? visible?.[0]
  const active = response.error && !response.data ? undefined : pinned || selected?.number
  const name = issues ? 'Issues' : label('合并请求')
  const set = (next: number) => {
    move(next)
    pin(undefined)
    select('')
  }
  return (
    <>
      <div className="host-bar">
        <strong className="font-medium">{name}</strong>
        {source}
        {issues && response.data?.publicRead && !remote.repo.publicRead && (
          <span className="host-badge">
            {label('公开')} · {label('只读')}
          </span>
        )}
        {!issues && (
          <span className="text-muted">{account.provider === 'gitlab' ? 'MR' : 'PR'}</span>
        )}
        <Search
          value={query}
          set={(s) => {
            search(s)
            pin(undefined)
          }}
        />
        <SettingsChoices<NonNullable<Query['filter']>>
          label={name}
          className="flex-wrap"
          value={filter}
          onChange={(f) => {
            const reuse = f === 'mine' && completeOpenList
            apply({ filter: f, openVersion: reuse ? remote.version : undefined })
            set(1)
          }}
          options={[
            ...(issues ? [] : [{ value: 'review' as const, label: label('待我评审') }]),
            { value: 'mine', label: label('我发起的') },
            { value: 'open', label: label('全部打开') },
            { value: 'closed', label: label('已关闭') },
          ]}
        />
        {!issues && info.writable && (
          <div className="ml-auto">
            <Button icon="plus" onClick={() => edit({ action: 'createPull' })}>
              {label('新建请求')}
            </Button>
          </div>
        )}
      </div>
      <div className="flex min-h-0 flex-1">
        <div className={active ? 'host-list' : 'flex min-w-0 flex-1 flex-col'}>
          {visible?.length ? (
            <div className="min-h-0 flex-1 overflow-auto" key={filter + page}>
              {visible.map((item) => (
                <button
                  key={item.number}
                  className="host-ticket-row"
                  aria-pressed={item.number === active}
                  onClick={() => {
                    select(item.number)
                    pin(undefined)
                  }}
                >
                  <span className="git-label-two" title={item.title} dir="auto">
                    {item.title}
                  </span>
                  <span className="flex min-w-0 items-baseline gap-2 text-2xs text-muted">
                    <span className="shrink-0 tabular-nums">#{item.number}</span>
                    <span className="truncate" title={'@' + item.author}>
                      @{item.author}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <Empty state={response} />
          )}
          <Pager
            footer
            page={page}
            more={response.data?.more}
            set={set}
            waiting={response.waiting}
          />
        </div>
        {active && (
          <Ticket
            key={active}
            id={active}
            publicList={remote.repo.publicRead || response.data?.publicRead}
            issues={issues}
            paused={response.waiting}
            summary={issues && selected?.body !== undefined ? selected : undefined}
          />
        )}
      </div>
    </>
  )
}

function Ticket({
  id,
  publicList,
  issues,
  paused,
  summary,
}: {
  id: string
  publicList?: boolean
  issues: boolean
  paused: boolean
  summary?: Issue
}) {
  const remote = useRemote()
  const result = useRead(
    { ...remote, paused },
    issues ? 'issue' : 'pull',
    summary ? null : { number: id },
  )
  const item = summary ?? result.data
  const pull = !issues && item && isPull(item) ? item : null
  const [reviewed, remember] = useState('')
  const changed = !!pull && !!reviewed && reviewed !== pull.sha
  useEffect(() => {
    if (!reviewed && pull) remember(pull.sha)
  }, [reviewed, pull])
  if (!item) return <Empty state={result} />
  return (
    <div className="flex min-w-0 flex-col flex-1 overflow-auto">
      <div className="host-ticket">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="select-text cursor-text text-sm" dir="auto">
            {item.title}
          </strong>
          <span className="host-target tabular-nums text-muted">#{item.number}</span>
          {issues && item.publicRead && !publicList && (
            <span className="host-badge">
              {label('公开')} · {label('只读')}
            </span>
          )}
          {item.state !== 'open' && (
            <span className="host-badge">
              {label(item.state === 'merged' ? '已合并' : '已关闭')}
            </span>
          )}
          <div className="flex-1" />
          <Button tone="link" icon="external" onClick={() => remote.open(item.web)}>
            {t('git.openRemote')}
          </Button>
        </div>
        {pull && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="host-target">{pull.source}</span>
            <Icon name="chevron-right" size={14} />
            <span className="host-target">{pull.target}</span>
            <span className="cursor-text select-text font-mono text-muted" title={pull.sha}>
              {shaLabel(pull.sha)}
            </span>
          </div>
        )}
        <div className="host-target flex items-center flex-wrap gap-x-3 gap-y-1 text-muted">
          <span>@{item.author}</span>
          <span className="tabular-nums">{date(item.date)}</span>
          {item.comments !== undefined && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Icon name="message-circle" size={14} />
              <span className="sr-only">{label('评论')}</span>
              {item.comments}
            </span>
          )}
        </div>
        {issues && !item.body?.trim() && <span className="text-muted">{label('暂无描述')}</span>}
        {item.body && (
          <div
            className={
              'select-text cursor-text whitespace-pre-wrap ' +
              (pull ? 'max-h-32 overflow-auto' : '')
            }
          >
            {item.body}
          </div>
        )}
        {pull && (
          <ReviewActions pull={pull} changed={changed} waiting={result.waiting || !!result.error} />
        )}
      </div>
      {issues && item.comments !== 0 && (
        <IssueComments
          publicLabel={publicList || item.publicRead}
          number={id}
          paused={paused || result.waiting}
        />
      )}
      {pull && changed && (
        <div className="host-bar text-warning">
          {label('重新审查')} · {shaLabel(reviewed)} → {shaLabel(pull.sha)}
        </div>
      )}
      {pull && (
        <PullDiff
          key={pull.sha}
          pull={pull}
          paused={result.waiting}
          review={changed ? () => remember(pull.sha) : undefined}
        />
      )}
    </div>
  )
}
function IssueComments({
  number,
  paused,
  publicLabel,
}: {
  number: string
  paused: boolean
  publicLabel?: boolean
}) {
  const [page, set] = useState(1)
  const state = useRead({ ...useRemote(), paused }, 'issueComments', { number, page })
  return (
    <>
      {state.data?.publicRead && !publicLabel && (
        <span className="px-3 text-xs text-muted">
          {label('评论')} · {label('公开')}
        </span>
      )}
      {state.data?.items.map((comment) => (
        <div key={comment.id} className="host-ticket border-t border-line-soft">
          <div className="host-target flex flex-wrap gap-x-3 gap-y-1 text-muted">
            <span>@{comment.author}</span>
            <span className="tabular-nums">{date(comment.date)}</span>
          </div>
          <div className="host-target whitespace-pre-wrap" dir="auto">
            {comment.body}
          </div>
        </div>
      ))}
      {!state.data && <Empty state={state} />}
      <Pager footer page={page} set={set} more={state.data?.more} waiting={state.waiting} />
    </>
  )
}

function isPull(ticket: Issue): ticket is Pull {
  return 'source' in ticket
}

function ReviewActions({
  pull,
  waiting,
  changed,
}: {
  pull: Pull
  waiting: boolean
  changed: boolean
}) {
  const { account, info, edit } = useRemote()
  const mine = pull.author.toLowerCase() === account.login.toLowerCase()
  const active = pull.state === 'open'
  const reviewable = account.provider !== 'gitee'
  const merge = info.writable && active && reviewable
  const canClose = (mine || info.writable) && pull.state !== 'merged'
  const ready = fullSha(pull.sha)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {active &&
          (pull.draft ? (
            <span className="host-badge">{label('草稿')}</span>
          ) : (
            pull.mergeable != null && (
              <span
                className={
                  'flex items-center gap-1 ' + (pull.mergeable ? 'text-success' : 'text-warning')
                }
              >
                <Icon name={pull.mergeable ? 'check-circle' : 'alert-circle'} size={15} />
                {label(pull.mergeable ? '可合并' : '无法合并')}
              </span>
            )
          ))}
        {pull.reviewers?.map((user) => (
          <span key={user} className="text-muted">
            @{user}
          </span>
        ))}
      </div>
      {ready && !info.publicRead && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={waiting}
            icon="message-circle"
            onClick={() => edit({ action: 'comment', pull })}
          >
            {label('评论')}
          </Button>
          {canClose && (
            <Button
              disabled={waiting}
              onClick={() => edit({ action: active ? 'close' : 'reopen', pull })}
            >
              {label(active ? '关闭请求' : '重新打开')}
            </Button>
          )}
          <div className="flex-1" />
          {active && reviewable && !mine && (
            <Button disabled={waiting || changed} onClick={() => edit({ action: 'approve', pull })}>
              {label('批准')}
            </Button>
          )}
          {merge && (
            <Button
              disabled={waiting || changed || pull.draft || pull.mergeable === false}
              tone="primary"
              onClick={() => edit({ action: 'merge', pull })}
            >
              {t('合并记录')}
            </Button>
          )}
        </div>
      )}
    </>
  )
}

function PullDiff({ pull, paused, review }: { pull: Pull; paused: boolean; review?: () => void }) {
  const [show, expand] = useState(false)
  const { number, source, target, sha } = pull
  const state = useRead(
    { ...useRemote(), paused },
    'changes',
    show ? { number, source, target, sha: sha || undefined } : null,
  )
  return (
    <>
      <div className="host-bar border-t">
        <Button
          icon={show ? 'chevron-down' : 'chevron-right'}
          tone="link"
          onClick={() => expand(!show)}
        >
          {label('变更文件')}
        </Button>
        {review && show && state.data && !state.waiting && !state.error && (
          <Button onClick={review}>{label('已审查')}</Button>
        )}
      </div>
      {show && (
        <div className="flex flex-1 flex-col min-h-[230px]">
          {state.data ? (
            <Diff head={sha} changes={state.data} revision={sha} />
          ) : (
            <Empty state={state} />
          )}
        </div>
      )}
    </>
  )
}
