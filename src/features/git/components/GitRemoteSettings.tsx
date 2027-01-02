import { useCallback, useState, type ReactNode } from 'react'
import { sanitizeGitText } from '../../../lib/redact'
import { notifyRemoteChange } from '../lib/remoteBranches'
import { updateGitGraphRemote } from '../lib/gitGraphState'
import { useT } from '../i18n'
import { api, errorCode, type GitRemoteDetails } from '../lib/ipc'
import { useDialogCopy } from './useDialogNotice'
import { reportGitError } from '../lib/gitErrors'
import limits from '../lib/gitUiLimits.json'
import { useGitRead } from '../lib/useGitRead'
import { branchMutation } from '../store/git'
import { useUi } from '../store/ui'
import { SettingsSave } from './GitSettingsSave'
import { Icon } from './Icon'
import { OperationOption, settingsButton, settingsInput } from './SettingsControls'
import { VirtualList } from './VirtualList'

type Draft = {
  original?: { name: string; details: GitRemoteDetails }
  name: string
  url: string
  useFetchUrl: boolean
  pushUrls: string[]
}
type InvalidFields = { name: boolean; url: boolean; pushUrls: boolean[] }
const iconButton =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg disabled:opacity-40'

/** The configuration footer can save a hidden draft. Only a visible section owns Git reads. */
function publishChange(root: string, previous: string | null, name: string | null) {
  updateGitGraphRemote(root, previous, name)
  notifyRemoteChange(root, previous, name)
}
export default function GitRemoteSettings({
  root,
  active,
  disabled,
  showNotice,
}: {
  root: string
  active: boolean
  disabled: boolean
  showNotice: (message: string, kind: 'success' | 'error') => void
}) {
  const t = useT()
  const [selected, select] = useState('origin')
  const [draft, edit] = useState<Draft | null>(null)
  const [invalid, setInvalid] = useState<InvalidFields | null>(null)
  const [revision, reload] = useState(0)
  const refresh = () => reload((n) => n + 1)
  const mutate = async (write: () => Promise<void>, onChanged: () => void) => {
    // A rename can succeed before a URL change fails. Reconcile on either outcome.
    let partial = false
    const result = await branchMutation(root, 'settings', write, true, true, (error) => {
      partial = errorCode(error) === 'git.remotePartial'
      if (!partial && errorCode(error) === 'git.remoteChanged') notifyRemoteChange(root, null, null)
      reportGitError(error, root, t('管理远程仓库'))
    })
    if (result || partial) onChanged()
    refresh()
    return result
  }
  const save = async () => {
    if (!draft) return true
    const name = draft.name.trim(),
      url = draft.url.trim()
    const { original } = draft
    const targets = draft.useFetchUrl ? [] : draft.pushUrls.map((value) => value.trim())
    if (
      original &&
      name === original.name &&
      url === original.details.url &&
      draft.useFetchUrl === original.details.useFetchUrl &&
      (draft.useFetchUrl ||
        (targets.length === original.details.pushUrls.length &&
          targets.every((value, index) => value === original.details.pushUrls[index])))
    ) {
      edit(null)
      return true
    }
    const fields = {
      name: !name,
      url: !url,
      pushUrls: targets.map(
        (value) => !value || targets.indexOf(value) !== targets.lastIndexOf(value),
      ),
    }
    if (fields.name || fields.url || fields.pushUrls.some(Boolean)) {
      setInvalid(fields)
      return { error: t('远端名称和地址不能为空或重复') }
    }
    if (
      original &&
      name !== original.name &&
      original.details.tracking.length &&
      !(await useUi.getState().confirm({
        title: t('管理远程仓库'),
        message: t('重命名远端确认', { from: original.name, to: name }),
        details: original.details.tracking,
      }))
    )
      return 'cancelled' as const
    return mutate(
      () =>
        api.gitSetRemote(
          root,
          original?.name ?? null,
          name,
          url,
          targets,
          original?.details.snapshot,
        ),
      () => {
        publishChange(root, original?.name ?? null, name)
        select(name)
        edit(null)
      },
    )
  }
  const remove = async (name: string, details: GitRemoteDetails) => {
    if (
      await useUi.getState().confirm({
        title: t('git.settings.removeRemote'),
        message: t('移除远端影响', { name, count: details.tracking.length }),
        details: details.tracking,
        danger: true,
      })
    ) {
      await mutate(
        () => api.gitRemoveRemote(root, name, details.snapshot),
        () => publishChange(root, name, null),
      )
    }
  }
  const readNames = useCallback(
    async (id: string) => (await api.gitRemotes(root, id, true)).map((remote) => remote.name),
    [root, active, revision],
  )
  const list = useGitRead(active ? readNames : null)
  const names = list?.data ?? []
  const current = names.includes(selected) ? selected : names[0]
  const copy = useDialogCopy(showNotice, active && !draft ? current : undefined)
  const readDetails = useCallback(
    (id: string) => api.gitRemoteDetails(root, current, id),
    [root, current, revision, !draft],
  )
  const info = useGitRead(active && current && !draft ? readDetails : null)
  const error = list?.error ?? info?.error
  const details = info?.data
  const update = (value: Draft | null) => {
    setInvalid(null)
    edit(value)
  }
  const multiple = names.length > 1
  const refreshButton = (
    <button
      type="button"
      className={iconButton}
      title={t('git.refreshTip')}
      aria-label={t('git.refreshTip')}
      disabled={disabled || !!draft}
      onClick={refresh}
    >
      <Icon name="refresh" size={13} />
    </button>
  )
  const addButton = (
    <button
      type="button"
      className={`${settingsButton} gap-1 ${multiple ? 'w-full' : ''}`}
      disabled={disabled || !!draft || !list?.data}
      onClick={() => edit({ name: '', url: '', useFetchUrl: true, pushUrls: [] })}
    >
      <Icon name="plus" size={12} />
      <span className="truncate" title={t('git.settings.addRemote')}>
        {t('git.settings.addRemote')}
      </span>
    </button>
  )
  const inlineActions = !multiple && (
    <>
      {refreshButton}
      {addButton}
    </>
  )
  return (
    <>
      <SettingsSave action={save} />
      {active && (
        <div className="flex min-w-0 rounded-[var(--r-popup)] border border-line-soft bg-panel text-xs">
          {multiple && (
            <div className="w-[26%] shrink-0 space-y-2 border-r border-line-soft p-2">
              <div className="flex items-center justify-between pl-1 text-muted">
                <span className="truncate" title={t('git.settings.remotes')}>
                  {t('git.settings.remotes')}
                </span>
                {refreshButton}
              </div>
              <VirtualList
                count={names.length}
                rowHeight={32}
                maxHeight={288}
                selectedIndex={names.indexOf(current)}
              >
                {(i) => (
                  <button
                    type="button"
                    title={names[i]}
                    aria-pressed={current === names[i] && (!draft || !!draft.original)}
                    className="flex h-full w-full items-center gap-2 rounded px-2 text-left hover:bg-hover aria-pressed:bg-row-selected aria-pressed:text-accent"
                    disabled={!!draft || disabled}
                    onClick={() => select(names[i])}
                  >
                    <Icon name="repository" size={14} />
                    <span className="truncate" title={names[i]}>
                      {names[i]}
                    </span>
                  </button>
                )}
              </VirtualList>
              {addButton}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-3 p-4">
            {draft ? (
              <RemoteEditor draft={draft} edit={update} disabled={disabled} invalid={invalid} />
            ) : details ? (
              <RemoteInfo
                key={current}
                root={root}
                name={current}
                details={details}
                copy={copy}
                actions={inlineActions}
                disabled={disabled}
                remove={() => void remove(current, details)}
                start={() =>
                  edit({
                    original: { name: current, details },
                    name: current,
                    url: details.url,
                    useFetchUrl: details.useFetchUrl,
                    pushUrls: details.useFetchUrl ? [] : details.pushUrls,
                  })
                }
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <p
                  role="status"
                  className={`mr-auto min-w-0 ${error ? 'break-words text-danger' : 'text-muted'}`}
                >
                  {(error && sanitizeGitText(error)) ||
                    (list?.data && !names.length ? t('error.git.noRemote') : t('diff.loading'))}
                </p>
                {inlineActions}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

function Tracking({ names }: { names: string[] }) {
  const t = useT()
  if (!names.length) return null
  return (
    <details>
      <summary className="cursor-pointer text-muted hover:text-fg">
        {t('跟踪此远端的本地分支', { count: names.length })}
      </summary>
      <VirtualList count={names.length} rowHeight={24} maxHeight={96}>
        {(i) => (
          <div className="truncate pl-4 leading-6" title={names[i]}>
            {names[i]}
          </div>
        )}
      </VirtualList>
    </details>
  )
}

function RemoteInfo({
  root,
  name,
  details,
  copy,
  actions,
  disabled,
  remove,
  start,
}: {
  root: string
  name: string
  details: GitRemoteDetails
  copy: (text: string, label: string) => void
  actions: ReactNode
  disabled: boolean
  remove: () => void
  start: () => void
}) {
  const t = useT()
  const [probe, setProbe] = useState<((id: string) => Promise<void>) | null>(null)
  const result = useGitRead(probe)
  const running = !!probe && !result
  // Two redacted URLs can look identical. Only merge addresses known to be equal.
  const sharedIndex =
    details.useFetchUrl || details.editable ? details.pushUrls.indexOf(details.url) : -1
  const sharedOnly = sharedIndex === 0 && details.pushUrls.length === 1
  const row = (url: string, shared = false) => (
    <div className="flex h-8 items-center gap-2 rounded bg-bg px-2">
      <span className="min-w-0 flex-1 select-text truncate font-mono" title={url}>
        {shared ? t('推送使用获取地址') : url}
      </span>
      <button
        type="button"
        className={iconButton}
        aria-label={t('git.graph.copyRef', { name: url })}
        title={t('diff.copy')}
        onClick={() => copy(url, t('diff.copy'))}
      >
        <Icon name="copy" size={13} />
      </button>
    </div>
  )
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto flex min-w-0 items-center gap-1.5 text-sm font-semibold">
          {actions && <Icon name="repository" size={15} />}
          <span className="truncate" title={name}>
            {name}
          </span>
        </h3>
        <button
          type="button"
          className={iconButton}
          aria-label={t('git.viewRemote')}
          title={t('git.viewRemote')}
          onClick={() =>
            void api.gitOpenRemote(root, name).catch((error) => reportGitError(error, root))
          }
        >
          <Icon name="external" size={15} />
        </button>
        {actions}
        <button
          type="button"
          className={settingsButton}
          disabled={disabled || !details.editable}
          onClick={start}
        >
          {t('common.edit')}
        </button>
        <button
          type="button"
          className={`${settingsButton} text-danger`}
          disabled={disabled}
          onClick={remove}
        >
          {t('git.settings.removeRemote')}
        </button>
      </div>
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-muted">
          <Icon name="git-fetch" size={14} />
          {t('获取地址')}
          {sharedOnly && (
            <span className="ml-1 flex items-center gap-2">
              <Icon name="git-push" size={14} />
              {t('推送地址')}
            </span>
          )}
        </div>
        {row(details.url)}
      </div>
      {!sharedOnly && (
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-muted">
            <Icon name="git-push" size={14} />
            {details.pushUrls.length > 1 ? (
              <span className="text-warning">
                {t('推送到全部地址', { count: details.pushUrls.length })}
              </span>
            ) : (
              t('推送地址')
            )}
          </div>
          <VirtualList count={details.pushUrls.length} rowHeight={34} maxHeight={170}>
            {(i) => row(details.pushUrls[i], i === sharedIndex)}
          </VirtualList>
        </div>
      )}
      <Tracking names={details.tracking} />
      {!details.editable && <p className="text-warning">{t('复杂远端配置只读')}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span
          role="status"
          className={
            result?.error
              ? 'break-all text-danger'
              : running
                ? 'git-motion-pending text-muted'
                : 'text-success'
          }
        >
          {result?.error
            ? sanitizeGitText(result.error)
            : running
              ? t('diff.loading')
              : result
                ? t('获取地址可读取')
                : ''}
        </span>
        <button
          type="button"
          className={settingsButton}
          aria-busy={running}
          disabled={disabled && !running}
          onClick={() =>
            setProbe(
              running
                ? null
                : () => (id: string) => api.gitTestRemote(root, name, details.snapshot, id),
            )
          }
        >
          {running ? t('common.cancel') : t('测试读取')}
        </button>
      </div>
    </>
  )
}

function RemoteEditor({
  draft,
  edit,
  disabled,
  invalid,
}: {
  draft: Draft
  edit: (value: Draft | null) => void
  disabled: boolean
  invalid: InvalidFields | null
}) {
  const t = useT()
  const { name, url, useFetchUrl, pushUrls } = draft
  const field = (
    label: string,
    value: string,
    invalid: boolean | undefined,
    change: (value: string) => void,
  ) => (
    <label className="block min-w-0 flex-1 text-muted">
      {label}
      <input
        type="text"
        className={`${settingsInput} mt-1 text-fg aria-[invalid=true]:border-danger`}
        aria-label={label}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        value={value}
        onChange={(e) => change(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
    </label>
  )
  return (
    <>
      <div className="flex items-center justify-between">
        <h3 className="font-medium">
          {t(draft.original ? 'common.edit' : 'git.settings.addRemote')}
        </h3>
        <button
          type="button"
          className={settingsButton}
          disabled={disabled}
          onClick={() => edit(null)}
        >
          {t('common.cancel')}
        </button>
      </div>
      {draft.original && <Tracking names={draft.original.details.tracking} />}
      {field(t('git.settings.remoteName'), name, invalid?.name, (name) => edit({ ...draft, name }))}
      {field(t('获取地址'), url, invalid?.url, (url) => edit({ ...draft, url }))}
      <OperationOption
        checked={useFetchUrl}
        disabled={disabled}
        label={t('推送使用获取地址')}
        onChange={(useFetchUrl) =>
          edit({ ...draft, useFetchUrl, pushUrls: pushUrls.length ? pushUrls : [url] })
        }
      />
      {!useFetchUrl && (
        <>
          {pushUrls.map((value, i) => (
            <div key={i} className="flex items-end gap-2">
              {field(t('推送地址序号', { index: i + 1 }), value, invalid?.pushUrls[i], (next) =>
                edit({ ...draft, pushUrls: pushUrls.map((v, index) => (i === index ? next : v)) }),
              )}
              {pushUrls.length > 1 && (
                <button
                  type="button"
                  className={iconButton}
                  disabled={disabled}
                  aria-label={t('移除推送地址', { index: i + 1 })}
                  title={t('移除推送地址', { index: i + 1 })}
                  onClick={() =>
                    edit({ ...draft, pushUrls: pushUrls.filter((_, index) => i !== index) })
                  }
                >
                  <Icon name="minus" size={14} />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            className={settingsButton}
            disabled={disabled || pushUrls.length >= limits.remotePushUrls}
            onClick={() => edit({ ...draft, pushUrls: [...pushUrls, ''] })}
          >
            {t('添加推送地址')}
          </button>
        </>
      )}
    </>
  )
}
