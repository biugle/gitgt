import { isCompositionKey } from '../../../shared/keyboard'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useGit, branchMutation } from '../store/git'
import { createBranch } from '../lib/actions'
import { api, errorText, type GitBranch, type GitStashEntry, type GitTag } from '../lib/ipc'
import { useUi } from '../store/ui'
import { absoluteTime } from '../lib/format'
import { useT } from '../i18n'
import { Icon } from './Icon'
import { Checkbox } from './Checkbox'
import { reportGitError } from '../lib/gitErrors'
import { SettingsChoices, settingsInput as field } from './SettingsControls'
import { GitStashBrowser } from './GitStashBrowser'
import { GitMergePreview } from './GitMergePreview'
import { dismissOnBackdrop } from './dialogBackdrop'
import { EmphasizedText } from './EmphasizedText'
import { GitDestructiveList } from './GitDestructiveList'

const GitUpstreamDialog = lazy(() => import('./GitUpstreamDialog'))

export type GitDialog =
  | { kind: 'upstream'; root: string; current: string; branch: GitBranch }
  | {
      kind: 'create' | 'forcePush' | 'stash' | 'popStash' | 'clearStash'
      root: string
      current: string
    }
  | { kind: 'identity'; root: string }
  | {
      kind: 'deleteTag'
      root: string
      tag: GitTag
      deleteRemote?: boolean
      remoteAvailable: boolean
    }
  | {
      kind: 'rename' | 'delete' | 'merge' | 'rebase' | 'checkoutAs'
      root: string
      current: string
      branch: GitBranch
      force?: boolean
    }

/** Git-specific forms retain the backdrop until mutations finish, keeping background edits out. */
export function GitDialogs({
  dialog,
  onClose,
  onChanged,
}: {
  dialog: GitDialog
  onClose: () => void
  onChanged?: () => void
}) {
  if (dialog.kind === 'popStash') return <GitStashBrowser root={dialog.root} onClose={onClose} />
  const key = `${dialog.root}:${dialog.kind}:${'branch' in dialog ? dialog.branch.name : ''}`
  if (dialog.kind === 'upstream')
    return (
      <Suspense fallback={null}>
        <GitUpstreamDialog
          key={key}
          root={dialog.root}
          branch={dialog.branch}
          onClose={onClose}
          onChanged={onChanged}
        />
      </Suspense>
    )
  return <GitDialogForm key={key} dialog={dialog} onClose={onClose} onChanged={onChanged} />
}
function GitDialogForm({
  dialog,
  onClose,
  onChanged,
}: {
  dialog: Exclude<GitDialog, { kind: 'upstream' }>
  onClose: () => void
  onChanged?: () => void
}) {
  const [keepIndex, setKeepIndex] = useState(false)
  const t = useT()
  const busy = useGit((s) => s.busy) !== null
  const mergeDefaults = useGit((s) => s.projectPreferences[dialog.root] ?? s.preferences)
  const info = useGit((s) => s.identities[dialog.root])
  const temporary = useGit((s) => s.temporaryIdentities[dialog.root])
  const defaultIdentity = info?.effective
  const [mode, setMode] = useState<'default' | 'temporary'>(temporary ? 'temporary' : 'default')
  const branch = 'branch' in dialog ? dialog.branch : null
  const current = 'current' in dialog ? dialog.current : ''
  const branchActionNeedsPreflight =
    (dialog.kind === 'rename' || dialog.kind === 'delete') && branch?.kind === 'local'
  const [branchWorktreeStatus, setBranchWorktreeStatus] = useState<
    'checking' | 'available' | 'blocked' | 'failed'
  >(() => (branchActionNeedsPreflight ? 'checking' : 'available'))
  const tag = dialog.kind === 'deleteTag' ? dialog.tag : null
  const tagDisplayName = tag ? (tag.kind === 'remote' ? `${tag.remote}/${tag.name}` : tag.name) : ''
  const tagPromptTemplate = tag
    ? t('git.tags.removeConfirm', { count: '\u0000', names: '\u0001' })
    : ''
  const tagNameSlot = tagPromptTemplate.indexOf('\u0001')
  const tagPrompt =
    tagNameSlot >= 0
      ? `${tagPromptTemplate.slice(0, tagNameSlot)}${tagPromptTemplate.slice(tagNameSlot + 1)}`
          .replace(/[ \t]*\n[ \t]*$/, '')
          .replace('\u0000', '1')
      : tagPromptTemplate
  const [name, setName] = useState(
    dialog.kind === 'identity'
      ? (temporary?.name ?? defaultIdentity?.name ?? '')
      : ['rename', 'checkoutAs'].includes(dialog.kind) && branch
        ? branch.kind === 'remote'
          ? branch.name.slice(branch.name.indexOf('/') + 1)
          : branch.name
        : '',
  )
  const [email, setEmail] = useState(temporary?.email ?? defaultIdentity?.email ?? '')
  const [checkout, setCheckout] = useState(true)
  const [mergeAutoCommit, setMergeAutoCommit] = useState(mergeDefaults.mergeAutoCommit)
  const [mergeLog, setMergeLog] = useState(mergeDefaults.mergeLog)
  const [deleteRemote, setDeleteRemote] = useState(
    () =>
      branch?.kind === 'remote' ||
      tag?.kind === 'remote' ||
      (dialog.kind === 'deleteTag' && Boolean(dialog.deleteRemote)),
  )
  const [force, setForce] = useState('force' in dialog && Boolean(dialog.force))
  const [entries, setEntries] = useState<GitStashEntry[]>([])
  const [selected, setSelected] = useState('')
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [running, setRunning] = useState(false)
  const ref = useRef<HTMLFormElement>(null)
  const locked = busy || running
  const close = () => {
    if (!locked) onClose()
  }
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input:not(:disabled), button:not(:disabled)')?.focus()
    if (dialog.kind === 'identity') void useGit.getState().loadIdentity(dialog.root, true)
  }, [dialog.kind, dialog.root])
  useEffect(() => {
    if (!branchActionNeedsPreflight || !branch) return
    let alive = true
    setBranchWorktreeStatus('checking')
    void api
      .gitWorktreeList(dialog.root)
      .then((worktrees) => {
        if (!alive) return
        const usedElsewhere =
          branch.name !== current && worktrees.some((worktree) => worktree.branch === branch.name)
        setBranchWorktreeStatus(usedElsewhere ? 'blocked' : 'available')
      })
      .catch((error) => {
        if (!alive) return
        setBranchWorktreeStatus('failed')
        reportGitError(error, dialog.root)
      })
    return () => {
      alive = false
    }
  }, [branchActionNeedsPreflight, branch?.name, current, dialog.root])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (isCompositionKey(event)) return
      if (event.key === 'Escape') {
        if (document.querySelector('[data-context-menu]') || useUi.getState().confirmReq) return
        event.preventDefault()
        event.stopPropagation()
        if (!locked) onClose()
      }
      if (event.key !== 'Tab') return
      const controls = [
        ...(ref.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled)',
        ) ?? []),
      ]
      if (!controls.length) {
        event.preventDefault()
        return
      }
      const first = controls[0],
        last = controls.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    window.addEventListener('keydown', keydown, true)
    return () => window.removeEventListener('keydown', keydown, true)
  }, [locked, onClose])
  const titles = {
    create: 'git.createBranch',
    identity: 'git.commitIdentity',
    rename: 'git.renameBranch',
    checkoutAs: 'git.checkoutAs',
    delete: 'git.deleteBranch',
    merge: 'git.mergeBranch',
    rebase: 'git.rebaseBranch',
    forcePush: 'git.forcePush',
    stash: 'git.stashChanges',
    popStash: 'git.popStash',
    clearStash: 'git.clearStash',
    deleteTag: 'git.tags.remove',
  } as const
  const danger =
    ['delete', 'deleteTag', 'forcePush', 'rebase', 'clearStash'].includes(dialog.kind) ||
    (['rename', 'checkoutAs'].includes(dialog.kind) && branch?.kind === 'remote')
  const identityValid = Boolean(
    name.trim() && /^[^\s<>@]+@[^\s<>@]+$/.test(email.trim()) && !/[<>]/.test(name),
  )
  const valid =
    !locked &&
    (dialog.kind === 'identity'
      ? mode === 'default' || identityValid
      : ['create', 'rename', 'checkoutAs'].includes(dialog.kind)
        ? Boolean(name.trim()) &&
          (dialog.kind === 'checkoutAs' || name.trim() !== branch?.name) &&
          (!branchActionNeedsPreflight || branchWorktreeStatus === 'available')
        : dialog.kind === 'popStash'
          ? Boolean(selected) && !loading
          : dialog.kind === 'delete'
            ? !branch?.current &&
              (!branchActionNeedsPreflight || branchWorktreeStatus === 'available')
            : true)
  useEffect(() => {
    if (dialog.kind !== 'popStash') return
    let disposed = false
    setLoading(true)
    void api
      .gitStashList(dialog.root)
      .then((page) => {
        if (disposed) return
        setEntries(page.entries)
        setHasMore(page.hasMore)
        setSelected(page.entries[0]?.sha ?? '')
      })
      .catch((error) => {
        if (!disposed) setListError(errorText(error))
      })
      .finally(() => {
        if (!disposed) setLoading(false)
      })
    return () => {
      disposed = true
    }
  }, [dialog.kind, dialog.root])
  const loadMore = async () => {
    if (loading || locked) return
    setLoading(true)
    try {
      const page = await api.gitStashList(dialog.root, entries.length)
      setEntries((previous) => [...previous, ...page.entries])
      setHasMore(page.hasMore)
    } catch (error) {
      reportGitError(error, dialog.root)
    } finally {
      setLoading(false)
    }
  }
  const submit = async () => {
    if (!valid) return
    setRunning(true)
    try {
      const git = useGit.getState()
      const target = branch ? { name: branch.name, kind: branch.kind } : null
      if (dialog.kind === 'checkoutAs' && branch && target) {
        const head = (await api.gitStatus(dialog.root)).head
        if (
          await branchMutation(
            dialog.root,
            t('git.checkoutAs'),
            () =>
              api.gitHistoryAction(dialog.root, {
                action: 'checkout-as',
                sha: branch.sha,
                expectedHead: head,
                name: name.trim(),
                source: target,
              }),
            true,
            true,
            undefined,
            { condition: 'CHECKOUT' },
          )
        )
          onClose()
        return
      }
      if (dialog.kind === 'identity') {
        git.setTemporaryIdentity(
          dialog.root,
          mode === 'temporary' ? { name: name.trim(), email: email.trim() } : null,
        )
        onClose()
        return
      }
      if (dialog.kind === 'create') {
        if (await createBranch(dialog.root, name.trim(), checkout)) onClose()
        return
      }
      if (dialog.kind === 'rename' && target) {
        if (await git.renameBranch(dialog.root, target, name.trim())) onClose()
        return
      }
      if (dialog.kind === 'delete' && target) {
        if (!(await git.deleteBranch(dialog.root, target, deleteRemote, force))) return
        onChanged?.()
      }
      if (dialog.kind === 'deleteTag' && tag) {
        if (
          !(await branchMutation(
            dialog.root,
            t('git.tags.remove'),
            () => api.gitDeleteTags(dialog.root, [tag], deleteRemote),
            true,
          ))
        )
          return
        onChanged?.()
      }
      if (
        (dialog.kind === 'merge' || dialog.kind === 'rebase') &&
        target &&
        !(await git.integrateBranch(
          dialog.root,
          target,
          dialog.kind === 'rebase',
          dialog.kind === 'merge' ? { commit: mergeAutoCommit, log: mergeLog } : undefined,
        ))
      ) {
        if (useGit.getState().statuses[dialog.root]?.operation) onClose()
        return
      }
      if (dialog.kind === 'forcePush' && !(await git.forcePush(dialog.root, onClose))) return
      if (
        dialog.kind === 'stash' &&
        !(await (keepIndex
          ? git.stashChanges(dialog.root, name.trim(), true)
          : git.stashChanges(dialog.root, name.trim())))
      )
        return
      if (dialog.kind === 'popStash') await git.popStash(dialog.root, selected)
      if (dialog.kind === 'clearStash' && !(await git.clearStash(dialog.root))) return
      onClose()
    } catch (error) {
      reportGitError(error, dialog.root)
    } finally {
      setRunning(false)
    }
  }
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4"
      onMouseDown={(event) => dismissOnBackdrop(event, close)}
    >
      <form
        ref={ref}
        role="dialog"
        data-git-dialog
        aria-modal="true"
        data-shortcut-dialog
        aria-label={t(titles[dialog.kind])}
        className={`${dialog.kind === 'identity' ? 'flex h-[480px] w-[760px] max-h-[88vh] flex-col' : dialog.kind === 'merge' || dialog.kind === 'rebase' ? 'flex w-[680px] max-h-[88vh] flex-col' : 'flex w-[420px] max-h-[88vh] flex-col'} max-w-full overflow-hidden rounded-dialog border border-line-soft bg-panel shadow-dialog`}
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <div className={`space-y-3 px-4 pb-4 pt-4 min-h-0 flex-1 overflow-auto`}>
          <h2
            className="text-md font-semibold text-fg min-w-0 truncate"
            title={t(titles[dialog.kind])}
          >
            {t(titles[dialog.kind])}
          </h2>
          {dialog.kind === 'identity' ? (
            <>
              <div className="flex justify-center">
                <SettingsChoices
                  label={t('git.identityMode')}
                  value={mode}
                  disabled={locked}
                  onChange={setMode}
                  options={[
                    { value: 'default', label: t('git.defaultIdentity') },
                    { value: 'temporary', label: t('git.temporaryIdentity') },
                  ]}
                />
              </div>
              <div className="space-y-2 rounded border border-line-soft bg-bg/50 px-2 py-2 text-center text-xs">
                {[
                  { label: t('git.projectIdentity'), value: defaultIdentity },
                  { label: t('git.globalIdentity'), value: info?.global },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <div className="mb-1 text-2xs text-muted">{label}</div>
                    <div
                      className="flex min-w-0 items-center justify-center gap-1 text-fg/85"
                      title={
                        value?.name ? `${value.name} (${value.email})` : t('git.identityUnset')
                      }
                    >
                      <Icon name="user" size={12} className="shrink-0" />
                      <span className="min-w-0 truncate">
                        {value?.name ? `${value.name} (${value.email})` : t('git.identityUnset')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <label className="block text-xs text-muted">
                {t('git.identityName')}
                <input
                  aria-label={t('git.identityName')}
                  value={mode === 'default' ? (defaultIdentity?.name ?? '') : name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={locked || mode === 'default'}
                  maxLength={200}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className={`${field} mt-1`}
                />
              </label>
              <label className="block text-xs text-muted">
                {t('git.identityEmail')}
                <input
                  aria-label={t('git.identityEmail')}
                  type="email"
                  value={mode === 'default' ? (defaultIdentity?.email ?? '') : email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={locked || mode === 'default'}
                  maxLength={320}
                  className={`${field} mt-1`}
                />
              </label>
              {mode === 'temporary' ? (
                <p className="text-2xs leading-relaxed text-accent">
                  {t('git.temporaryIdentityHint')}
                </p>
              ) : null}
            </>
          ) : (
            <>
              {dialog.kind !== 'deleteTag' ? (
                <div
                  className="truncate rounded border border-line-soft bg-bg/50 px-2 py-2 text-xs text-muted"
                  title={current}
                >
                  {t('git.currentBranchLabel')} <span className="text-fg">{current}</span>
                </div>
              ) : null}
              {branchActionNeedsPreflight && branchWorktreeStatus === 'checking' ? (
                <p className="text-xs text-muted">{t('diff.loading')}</p>
              ) : null}
              {branchActionNeedsPreflight && branchWorktreeStatus === 'blocked' ? (
                <p className="text-sm leading-relaxed text-warning">{t('error.git.branchInUse')}</p>
              ) : null}
              {['create', 'rename', 'checkoutAs'].includes(dialog.kind) ? (
                <>
                  {['rename', 'checkoutAs'].includes(dialog.kind) && branch ? (
                    <div className="space-y-1">
                      <p className="text-xs text-muted">{t('git.originalBranchName')}</p>
                      <p
                        className="min-w-0 break-all rounded border border-line-soft bg-bg/50 px-2 py-2 text-sm font-semibold text-accent"
                        title={branch.name}
                      >
                        {branch.name}
                      </p>
                    </div>
                  ) : null}
                  <label className="block text-xs text-muted">
                    {t(dialog.kind === 'create' ? 'git.newBranchName' : 'git.renameNewName')}
                    <input
                      aria-label={t(
                        dialog.kind === 'create' ? 'git.newBranchName' : 'git.renameNewName',
                      )}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      disabled={locked}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className={`${field} mt-1 ${dialog.kind === 'rename' && branch?.kind === 'remote' ? 'border-danger/50 font-medium text-danger/90' : dialog.kind === 'rename' && branch?.kind === 'local' ? 'font-medium text-accent' : ''}`}
                    />
                  </label>
                  {dialog.kind === 'create' ? (
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        label={t('git.checkoutNewBranch')}
                        checked={checkout}
                        disabled={locked}
                        onChange={setCheckout}
                      />
                      {t('git.checkoutNewBranch')}
                    </label>
                  ) : dialog.kind === 'rename' && branch?.kind === 'remote' ? (
                    <p className="text-xs leading-relaxed text-warning">
                      {t('git.remoteRenameHint')}
                    </p>
                  ) : null}
                </>
              ) : null}
              {(dialog.kind === 'delete' && branch) || tag ? (
                <>
                  {branch ? (
                    <p className="break-words text-right text-sm text-fg/80" title={branch.name}>
                      {t('git.deleteBranchConfirm', { name: '\u0000' }).split('\u0000')[0]}
                      <span
                        data-branch-name
                        className={`mx-1 text-md ${branch.kind === 'remote' ? 'font-semibold text-danger/90' : 'text-warning'}`}
                      >
                        {branch.name}
                      </span>
                      {t('git.deleteBranchConfirm', { name: '\u0000' }).split('\u0000')[1]}
                    </p>
                  ) : tag ? (
                    <>
                      <p className="break-words text-left text-sm text-fg/85">
                        <EmphasizedText
                          text={tagPrompt}
                          emphasis={[{ value: '1', className: 'font-bold text-danger' }]}
                        />
                      </p>
                      <GitDestructiveList
                        label={t('git.graph.tagName')}
                        details={[
                          {
                            label: tagDisplayName,
                            tone: tag.kind === 'remote' ? 'remote' : 'default',
                          },
                        ]}
                        className="max-h-32"
                      />
                    </>
                  ) : null}
                  {branch || (tag && (dialog.kind !== 'deleteTag' || dialog.remoteAvailable)) ? (
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-danger">
                      <Checkbox
                        label={t(branch ? 'git.deleteRemoteBranch' : 'git.tags.deleteRemote')}
                        checked={deleteRemote}
                        disabled={
                          locked ||
                          (branch
                            ? branch.kind === 'remote' || !branch.upstream
                            : tag?.kind === 'remote')
                        }
                        onChange={setDeleteRemote}
                      />
                      {t(branch ? 'git.deleteRemoteBranch' : 'git.tags.deleteRemote')}
                    </label>
                  ) : null}
                  {branch?.kind === 'local' ? (
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-danger">
                      <Checkbox
                        label={t('git.forceDeleteBranch')}
                        checked={force}
                        disabled={locked}
                        onChange={setForce}
                      />
                      {t('git.forceDeleteBranch')}
                    </label>
                  ) : null}
                </>
              ) : null}
              {(dialog.kind === 'merge' || dialog.kind === 'rebase') && branch ? (
                <>
                  <div
                    className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded border border-line-soft bg-bg/50 px-3 py-2"
                    role="group"
                    aria-label={t(titles[dialog.kind])}
                  >
                    {dialog.kind === 'rebase' ? (
                      <>
                        <div
                          data-rebase-inputs
                          className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 gap-y-1"
                        >
                          <span
                            data-branch-direction-source
                            className="grid min-w-0 gap-0.5 rounded bg-accent/10 px-2 py-1"
                            title={current}
                            data-tip={current}
                          >
                            <span className="truncate text-2xs font-medium text-muted">
                              {t('git.rebase.direction.current')}
                            </span>
                            <span className="truncate font-semibold text-accent" title={current}>
                              {current}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className="row-span-2 px-0.5 text-lg font-bold text-muted"
                          >
                            +
                          </span>
                          <span
                            data-rebase-base
                            className="grid min-w-0 gap-0.5 rounded bg-warning/10 px-2 py-1"
                            title={branch.name}
                            data-tip={branch.name}
                          >
                            <span className="truncate text-2xs font-medium text-muted">
                              {t('git.rebase.direction.base')}
                            </span>
                            <span
                              className="truncate font-semibold text-warning"
                              title={branch.name}
                            >
                              {branch.name}
                            </span>
                          </span>
                        </div>
                        <span
                          data-rebase-direction-arrow
                          aria-hidden="true"
                          className="flex items-center gap-0.5 px-1 text-warning"
                        >
                          <span
                            data-rebase-dashed-line
                            className="w-3 border-t border-dashed border-warning"
                          />
                          <Icon name="rotate-ccw" size={13} />
                          <span className="text-lg font-bold">→</span>
                        </span>
                        <span
                          data-branch-direction-target
                          className="grid min-w-0 gap-0.5 rounded bg-success/10 px-2 py-1"
                          title={current}
                          data-tip={current}
                        >
                          <span className="truncate text-2xs font-medium text-muted">
                            {t('git.rebase.direction.rewritten')}
                          </span>
                          <span className="truncate font-semibold text-success" title={current}>
                            {current}
                          </span>
                        </span>
                      </>
                    ) : (
                      <>
                        <span
                          data-branch-direction-source
                          className="min-w-0 break-all rounded bg-accent/10 px-2 py-1 font-semibold text-accent"
                          title={branch.name}
                        >
                          {branch.name}
                        </span>
                        <span aria-hidden="true" className="px-1 text-lg font-bold text-muted">
                          →
                        </span>
                        <span
                          data-branch-direction-target
                          className="min-w-0 break-all rounded bg-success/10 px-2 py-1 font-semibold text-success"
                          title={current}
                        >
                          {current}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="break-words text-sm leading-relaxed text-muted">
                    {t(dialog.kind === 'merge' ? 'git.mergeConfirm' : 'git.rebaseConfirm', {
                      branch: branch.name,
                      current,
                    })}
                  </p>
                  {dialog.kind === 'merge' ? (
                    <div className="space-y-2">
                      {!locked && (
                        <GitMergePreview root={dialog.root} kind={branch.kind} name={branch.name} />
                      )}
                      <label className="flex cursor-pointer items-start gap-2 text-sm text-fg">
                        <Checkbox
                          label={t('git.settings.mergeAutoCommit')}
                          checked={mergeAutoCommit}
                          disabled={locked}
                          onChange={setMergeAutoCommit}
                        />
                        <span className="min-w-0">{t('git.settings.mergeAutoCommit')}</span>
                      </label>
                      <label className="flex cursor-pointer items-start gap-2 text-sm text-fg">
                        <Checkbox
                          label={t('git.settings.mergeLog')}
                          checked={mergeLog}
                          disabled={locked}
                          onChange={setMergeLog}
                        />
                        <span className="min-w-0">{t('git.settings.mergeLog')}</span>
                      </label>
                    </div>
                  ) : null}
                </>
              ) : null}
              {dialog.kind === 'stash' ? (
                <label className="block text-xs text-muted">
                  {t('git.stashMessage')}
                  <input
                    aria-label={t('git.stashMessage')}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    disabled={locked}
                    maxLength={1000}
                    className={`${field} mt-1`}
                    placeholder={t('git.stashMessageHint')}
                  />
                </label>
              ) : null}
              {dialog.kind === 'stash' ? (
                <label className="flex cursor-pointer items-center gap-2 text-sm text-fg">
                  <Checkbox
                    label={t('git.stash.keepIndex')}
                    checked={keepIndex}
                    disabled={locked}
                    onChange={setKeepIndex}
                  />
                  {t('git.stash.keepIndex')}
                </label>
              ) : null}
              {dialog.kind === 'clearStash' ? (
                <p className="text-sm leading-relaxed text-warning">{t('git.clearStashConfirm')}</p>
              ) : null}
              {dialog.kind === 'popStash' ? (
                <div
                  className="max-h-64 overflow-auto rounded border border-line-soft"
                  role="radiogroup"
                  aria-label={t('git.popStash')}
                >
                  {entries.map((entry) => (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected === entry.sha}
                      key={entry.sha}
                      disabled={locked}
                      onClick={() => setSelected(entry.sha)}
                      className={`flex w-full cursor-pointer flex-col gap-1 border-b border-line/60 px-2 py-2 text-left last:border-0 ${selected === entry.sha ? 'bg-active text-fg' : 'text-muted hover:bg-hover'}`}
                    >
                      <span className="text-xs">
                        {entry.selector} · {absoluteTime(entry.time)}
                      </span>
                      <span className="w-full truncate text-sm" title={entry.message}>
                        {entry.message}
                      </span>
                    </button>
                  ))}
                  {!entries.length ? (
                    <p className="px-2 py-4 text-xs text-muted">
                      {listError || t(loading ? 'branch.loading' : 'git.noStashes')}
                    </p>
                  ) : null}
                  {hasMore ? (
                    <button
                      type="button"
                      disabled={locked || loading}
                      className="w-full px-2 py-2 text-xs text-accent hover:bg-hover"
                      onClick={() => void loadMore()}
                    >
                      {t('common.loadMore')}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {dialog.kind === 'forcePush' ? (
                <p className="text-sm leading-relaxed text-warning">{t('git.forcePushHint')}</p>
              ) : null}
            </>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-3 py-2.5">
          <button
            type="button"
            onClick={close}
            disabled={locked}
            className="flex h-7 cursor-pointer items-center justify-center rounded border border-line px-3 text-sm text-muted hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span className="min-w-0 truncate" title={t('common.cancel')}>
              {t('common.cancel')}
            </span>
          </button>
          <button
            type="submit"
            disabled={!valid}
            className={`flex h-7 cursor-pointer items-center justify-center rounded px-3 text-sm font-medium text-accent-fg disabled:cursor-not-allowed disabled:opacity-40 ${danger ? 'git-button-danger' : 'git-button-primary'}`}
          >
            {locked
              ? t('git.processing')
              : t(
                  dialog.kind === 'delete' || dialog.kind === 'deleteTag'
                    ? 'common.delete'
                    : dialog.kind === 'identity'
                      ? 'common.save'
                      : titles[dialog.kind],
                )}
          </button>
        </div>
      </form>
    </div>
  )
}
