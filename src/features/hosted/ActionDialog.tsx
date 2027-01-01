import { useLayoutEffect, useRef, useState } from 'react'
import { GitToolDialog } from '../git/components/GitToolDialog'
import { Picker } from '../git/components/Picker'
import { settingsInput, settingsPicker } from '../git/components/SettingsControls'
import { useDialogNotice } from '../git/components/useDialogNotice'
import { currentLocale, t } from '../git/i18n'
import { hosted, hostedError } from './api'
import { Diff } from './History'
import { label } from './labels'
import { RefPicker } from './References'
import {
  Button,
  Empty,
  Tool,
  fullSha,
  lostAuthorization,
  shaLabel,
  useRead,
  useRemote,
  type Form,
  type Branch,
} from './shared'
import type { Query } from './model'

function title(action: Form['action']) {
  switch (action) {
    case 'createBranch':
      return t('git.createBranch')
    case 'createTag':
      return t('git.tags.add')
    case 'deleteBranch':
      return t('git.deleteBranch')
    case 'deleteTag':
      return t('git.tags.remove')
    case 'compare':
      return t('git.compare.reviewTitle')
    case 'createPull':
      return label('新建请求')
    case 'mergeBranch':
    case 'merge':
      return t('合并记录')
    case 'close':
      return label('关闭请求')
    case 'reopen':
      return label('重新打开')
    case 'approve':
      return label('批准')
    case 'comment':
      return label('评论')
  }
}

export function ActionDialog({ form, close }: { form: Form; close: () => void }) {
  const remote = useRemote()
  const { account, repo, info, done } = remote
  const { action } = form
  const create = action === 'createBranch' || action === 'createTag'
  const deleting = 'ref' in form
  const compare = action === 'compare'
  const pair = 'source' in form || compare || action === 'createPull' || action === 'mergeBranch'
  const initial = 'source' in form ? form.source : 'base' in form ? form.base : undefined
  const [source, from] = useState<Branch | undefined>(initial)
  const [target, to] = useState<Branch | undefined>(() =>
    action !== 'mergeBranch' && info.defaultBranch && initial?.name !== info.defaultBranch
      ? { name: info.defaultBranch, sha: '' }
      : undefined,
  )
  const [name, rename] = useState('')
  const [body, describe] = useState('')
  const [strategy, choose] = useState<NonNullable<Query['strategy']>>('merge')
  const [pending, set] = useState(false)
  const [settled, finish] = useState<{ message: string; stale: boolean }>()
  const alive = useRef(true)
  const submitted = useRef(false)
  useLayoutEffect(
    () => () => {
      alive.current = false
    },
    [],
  )
  const distinct = !!source && !!target && source.name !== target.name
  const comparison = useRead(
    remote,
    'compare',
    compare && distinct
      ? { source: source.sha || source.name, target: target.sha || target.name }
      : null,
    true,
  )
  const pull = 'pull' in form ? form.pull : null
  // Once a write has been rejected the user can close immediately. The
  // optional reread follows the same cancellation and access rules as Review.
  const fresh = useRead(
    remote,
    'pull',
    settled?.stale && pull ? { number: pull.number } : null,
    true,
  )
  const latest = fresh.data?.sha
  const fallback =
    pending || comparison.waiting
      ? { message: t('tasks.running'), kind: 'info' as const }
      : settled || comparison.error
        ? { message: settled?.message || comparison.error!, kind: 'error' as const }
        : undefined
  const { notice, showNotice, dismissNotice } = useDialogNotice(null, fallback)
  const valid = create
    ? name.trim() && source && fullSha(source.sha)
    : action === 'createPull'
      ? distinct && name.trim()
      : action === 'mergeBranch'
        ? distinct && fullSha(source.sha) && fullSha(target.sha)
        : action === 'comment'
          ? body.trim()
          : true
  const submit = async () => {
    if (compare || !valid || submitted.current || settled) return
    submitted.current = true
    set(true)
    dismissNotice()
    const params: Query = { account, repo }
    if (pull) {
      const { number, sha, source, target } = pull
      Object.assign(params, { number, sha, source, target })
      if (action === 'merge') params.strategy = strategy
      if (action === 'comment') params.body = body
    } else if (deleting) {
      params.sha = form.ref.sha
      params.name = form.ref.name
    } else if (create) {
      params.name = name.trim()
      params.sha = source?.sha
    } else {
      params.source = source?.name
      params.target = target?.name
      if (action === 'createPull') {
        params.title = name.trim()
        params.body = body
      } else {
        params.sha = source?.sha
        params.targetSha = target?.sha
      }
    }
    try {
      const result = await hosted(action, params)
      if (alive.current) done(result ?? undefined)
    } catch (reason) {
      if (!alive.current) return
      const message = hostedError(reason, currentLocale())
      if (lostAuthorization(reason)) remote.denied(message)
      else if (['unknown', 'stale', 'missing', 'denied'].includes(String(reason)))
        finish({ message, stale: reason === 'stale' })
      else showNotice(message, 'error')
    } finally {
      if (alive.current) {
        set(false)
        submitted.current = false
      }
    }
  }
  const field = (key: 'title' | 'name' | 'body', text: string) => (
    <label className="host-field">
      <span>{text}</span>
      {key === 'body' ? (
        <textarea
          aria-label={text}
          rows={5}
          className="w-full text-sm"
          maxLength={65536}
          value={body}
          onChange={(e) => describe(e.target.value)}
        />
      ) : (
        <input
          aria-label={text}
          className={settingsInput}
          maxLength={1024}
          value={name}
          onChange={(e) => rename(e.target.value)}
          autoComplete="off"
        />
      )}
    </label>
  )
  const picker = (text: string, branch: Branch | undefined, select: (b: Branch) => void) => (
    <div className="host-field">
      <span>{text}</span>
      <RefPicker
        title={text}
        branch={branch}
        notice={showNotice}
        pick={select}
        allowTags={create}
        disabled={pending || !!settled}
      />
    </div>
  )
  return (
    <GitToolDialog
      title={title(action)}
      headerNotice={notice}
      onClose={settled ? () => done() : close}
      wide={compare}
      scroll={!compare}
      fill={compare}
      busy={pending}
      footer={
        !compare && (
          <Button
            onClick={() => void submit()}
            disabled={!valid || pending || !!settled}
            tone={deleting ? 'danger' : 'primary'}
          >
            {title(action)}
          </Button>
        )
      }
    >
      <div className="host-target">
        <strong>
          {account.host}/{repo.path}
        </strong>{' '}
        · @{account.login}
      </div>
      <fieldset className="host-fields" disabled={pending || !!settled}>
        {deleting && (
          <>
            <strong className="host-target text-danger">
              {form.ref.name} · {form.ref.sha}
            </strong>
            <span className="text-danger">{label('删除确认')}</span>
          </>
        )}
        {create && (
          <>
            {picker(label('选择起点'), source, from)}
            {source && <span className="host-target font-mono text-muted">{source.sha}</span>}
            {field(
              'name',
              t(action === 'createBranch' ? 'git.graph.branchName' : 'git.graph.tagName'),
            )}
          </>
        )}
        {pair && (
          <>
            <div className="host-pair">
              {picker(label('源分支'), source, from)}
              {action !== 'mergeBranch' && (
                <Tool
                  name="rotate-ccw"
                  title={t('git.compare.swap')}
                  run={() => {
                    from(target)
                    to(source)
                  }}
                />
              )}
              {picker(label('目标分支'), target, to)}
            </div>
            {source && target && (
              <span className="host-target text-muted">
                {source.name} {shaLabel(source.sha)} → {target.name} {shaLabel(target.sha)}
              </span>
            )}
          </>
        )}
        {action === 'createPull' && (
          <>
            {field('title', label('标题'))}
            {field('body', label('说明'))}
          </>
        )}
        {pull && (
          <>
            <strong className="host-target">
              #{pull.number} · {pull.title}
            </strong>
            <div className="host-target">
              {pull.source} → {pull.target} · {pull.sha}
            </div>
            {latest && latest !== pull.sha && (
              <div className="host-target text-danger">
                {label('重新审查')} · {latest}
              </div>
            )}
            {action === 'comment' && field('body', label('评论'))}
            {action === 'merge' && (
              <div className="host-field">
                <span>{label('合并方式')}</span>
                <Picker
                  label={label('合并方式')}
                  hideLabel
                  className={settingsPicker}
                  value={strategy}
                  disabled={pending || !!settled}
                  options={[
                    { id: 'merge', label: 'Merge' },
                    { id: 'squash', label: 'Squash' },
                    ...(account.provider === 'github' || account.provider === 'gitea'
                      ? [{ id: 'rebase', label: 'Rebase' }]
                      : []),
                  ]}
                  onPick={(value) => {
                    if (value === 'merge' || value === 'squash' || value === 'rebase') choose(value)
                  }}
                />
              </div>
            )}
          </>
        )}
      </fieldset>
      {compare &&
        distinct &&
        (comparison.data ? (
          <Diff
            dialog
            head={source.sha}
            changes={comparison.data}
            revision={JSON.stringify([source, target])}
          />
        ) : (
          <Empty state={comparison} />
        ))}
    </GitToolDialog>
  )
}
