import { isCompositionKey } from '../../../shared/keyboard'
import {
  dropRebaseSelection,
  formatSquashedCommitMessage,
  moveRebaseSelection,
  rebaseGroups,
  rebaseMessageTarget,
  setRebaseEditAction,
  squashRebaseSelection,
} from '../lib/rebaseSelection'
import { RebaseCommitList } from './RebaseCommitList'
import { GitGraphFiles } from './GitGraphFiles'
import { GitMergePreview } from './GitMergePreview'
import { useEffect, useRef, useState } from 'react'
import {
  api,
  type GitGraphCommit,
  type GitHistoryAction,
  type GitRebaseEntry,
  type GitRebasePlan,
  type GitFile,
} from '../lib/ipc'
import { useT } from '../i18n'
import { useUi } from '../store/ui'
import { branchMutation, commitIdentity } from '../store/git'
import { budget } from '../lib/memoryBudget'
import { reportGitError } from '../lib/gitErrors'
import { GitRevisionFilePreview } from './GitRevisionPreview'
import { settingsButton, settingsInput, settingsPicker } from './SettingsControls'
import { blockEscapeDismissal, dismissOnBackdrop } from './dialogBackdrop'
import { Icon } from './Icon'
import { Checkbox } from './Checkbox'
import { Picker } from './Picker'

export type GitHistoryDialog = {
  root: string
  commit: GitGraphCommit
  head: string
  branch: string
  initialName?: string
  source?: GitHistoryAction['source']
  action: GitHistoryAction['action'] | 'interactive'
}

function rebasePlanFits(plan: GitRebasePlan) {
  const encoder = new TextEncoder()
  return (
    encoder.encode(JSON.stringify(plan)).length <= budget.gitRebasePlanBytes() &&
    plan.entries.every(
      (entry) =>
        entry.message == null ||
        encoder.encode(entry.message).length <= budget.gitRebaseMessageBytes(),
    )
  )
}

export function GitHistoryDialogs({
  dialog,
  onClose,
  onChanged,
}: {
  dialog: GitHistoryDialog
  onClose: () => void
  onChanged: () => void
}) {
  const t = useT()
  const [checkoutBranches, setCheckoutBranches] = useState<
    { name: string; kind: 'local' | 'remote' }[] | null
  >(dialog.action === 'checkout' ? null : [])
  const [checkoutTarget, setCheckoutTarget] = useState('')
  const [name, setName] = useState(dialog.initialName ?? ''),
    [mode, setMode] = useState<'soft' | 'mixed' | 'hard'>('mixed'),
    [parent, setParent] = useState(1),
    [checkout, setCheckout] = useState(false)
  const [commitImmediately, setCommitImmediately] = useState(true),
    [includeSource, setIncludeSource] = useState(true)
  const [plan, setPlan] = useState<GitRebasePlan | null>(null),
    [original, setOriginal] = useState<GitRebaseEntry[]>([])
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set([0]))
  const selectionAnchor = useRef(0)
  const [selected, setSelected] = useState(0),
    [files, setFiles] = useState<GitFile[]>([]),
    [file, setFile] = useState<GitFile>(),
    [filesKey, setFilesKey] = useState(''),
    [running, setRunning] = useState(false),
    [moreFiles, setMoreFiles] = useState(false),
    [filesLoading, setFilesLoading] = useState(false)
  const filesOffset = useRef(0),
    fileGeneration = useRef(0),
    filesRequest = useRef('')
  const [message, setMessage] = useState<{
      sha: string
      value: string
      kind: 'commit' | 'squash'
    } | null>(null),
    [messageLoading, setMessageLoading] = useState(false)
  const messageRequest = useRef('')
  const previewGroup = plan
    ? rebaseGroups(plan.entries).find(
        (group) =>
          group.last > group.first &&
          selectedIndices.size === group.last - group.first + 1 &&
          Array.from(
            { length: group.last - group.first + 1 },
            (_, offset) => group.first + offset,
          ).every((index) => selectedIndices.has(index)),
      )
    : undefined
  const squashResult = plan ? squashRebaseSelection(plan.entries, selectedIndices) : null
  const canApplySquash = Boolean(plan && squashResult)
  const dropResult = plan ? dropRebaseSelection(plan.entries, selectedIndices) : null
  const canDrop = Boolean(plan && dropResult)
  const messageTarget = plan ? rebaseMessageTarget(plan.entries, selectedIndices) : null
  const moveUp = plan ? moveRebaseSelection(plan.entries, selectedIndices, 'up') : null
  const moveDown = plan ? moveRebaseSelection(plan.entries, selectedIndices, 'down') : null
  const canExecuteRebase = Boolean(plan && rebasePlanFits(plan))
  const preview = plan
    ? previewGroup
      ? { ...plan.entries[previewGroup.last], parents: plan.entries[previewGroup.first].parents }
      : plan.entries[selected]
    : undefined
  const previewKey = preview ? [dialog.root, preview.sha, preview.parents[0]].join('\0') : ''
  const previewFile = filesKey === previewKey ? file : undefined
  const previewTitle =
    previewGroup && plan
      ? (plan.entries[previewGroup.last].message ??
        formatSquashedCommitMessage(plan.entries, previewGroup))
      : (plan?.entries[selected]?.message ?? plan?.entries[selected]?.subject)
  const choose = (
    index: number,
    event: Pick<React.MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>,
  ) => {
    setSelected(index)
    setSelectedIndices((current) => {
      const next = event.ctrlKey || event.metaKey ? new Set(current) : new Set<number>()
      if (event.shiftKey)
        for (
          let at = Math.min(selectionAnchor.current, index);
          at <= Math.max(selectionAnchor.current, index);
          at++
        )
          next.add(at)
      else {
        if (next.has(index)) next.delete(index)
        else next.add(index)
        selectionAnchor.current = index
      }
      return next
    })
  }
  const squash = () => {
    if (!plan || !squashResult || !canApplySquash) return
    const result = squashResult
    setPlan({ ...plan, entries: result.entries })
    setSelected(result.last)
    setSelectedIndices(
      new Set(
        Array.from({ length: result.last - result.first + 1 }, (_, index) => result.first + index),
      ),
    )
    selectionAnchor.current = result.last
  }
  const drop = () => {
    if (!plan || !dropResult || !canDrop) return
    setPlan({ ...plan, entries: dropResult })
  }
  const restorePlan = () => {
    if (!plan) return
    const entries = original.map((entry) => ({ ...entry }))
    const newest = entries.length - 1
    setPlan({ ...plan, entries })
    setSelected(newest)
    setSelectedIndices(newest >= 0 ? new Set([newest]) : new Set())
    selectionAnchor.current = newest
  }
  const applyMove = (result: NonNullable<typeof moveUp>) => {
    if (!plan) return
    setPlan({ ...plan, entries: result.entries })
    setSelected(result.last)
    setSelectedIndices(
      new Set(
        Array.from({ length: result.last - result.first + 1 }, (_, index) => result.first + index),
      ),
    )
    selectionAnchor.current = result.last
  }
  const labels = {
    'checkout-as': 'git.checkoutAs',
    branch: 'git.graph.branch',
    merge: 'git.graph.merge',
    checkout: 'git.graph.checkout',
    return: 'git.graph.return',
    tag: 'git.graph.tag',
    reset: 'git.graph.reset',
    recover: 'git.rebase.recover',
    rebase: 'git.graph.rebase',
    revert: 'git.graph.revert',
    'cherry-pick': 'git.graph.pick',
    interactive: 'git.graph.interactive',
  } as const
  const title = t(labels[dialog.action], { branch: dialog.branch })
  useEffect(() => {
    if (dialog.action !== 'checkout') return
    let alive = true
    const requestId = `checkout:${crypto.randomUUID()}`
    void api
      .gitCheckoutTargets(dialog.root, dialog.commit.sha, requestId)
      .then((names) => {
        if (!names.length && dialog.source) throw { code: 'git.graphChanged', params: {} }
        if (alive) {
          setCheckoutBranches(names)
          const selected =
            names.find((target) => target.kind === 'local' && target.name === dialog.branch) ??
            names.find((target) => target.kind === 'local') ??
            names[0]
          setCheckoutTarget(selected ? `${selected.kind}:${selected.name}` : '')
          setName(
            selected
              ? selected.kind === 'remote'
                ? selected.name.slice(selected.name.indexOf('/') + 1)
                : selected.name
              : '',
          )
        }
      })
      .catch((error) => {
        if (alive) {
          reportGitError(error, dialog.root, title)
          onClose()
        }
      })
    return () => {
      alive = false
      void api.gitCancelRead(requestId).catch(() => {})
    }
  }, [dialog.root, dialog.commit.sha, dialog.action])
  useEffect(() => {
    if (dialog.action !== 'interactive') return
    let alive = true
    void api
      .gitRebasePlan(dialog.root, dialog.commit.sha, budget.gitRebaseCommits())
      .then((plan) => {
        if (alive) {
          setPlan(plan)
          setOriginal(plan.entries.map((entry) => ({ ...entry })))
          const newest = plan.entries.length - 1
          setSelected(newest)
          setSelectedIndices(newest >= 0 ? new Set([newest]) : new Set())
          selectionAnchor.current = newest
        }
      })
      .catch((error) => {
        if (alive) {
          reportGitError(error, dialog.root, title)
          onClose()
        }
      })
    return () => {
      alive = false
    }
  }, [dialog.root, dialog.commit.sha, dialog.action])
  useEffect(() => {
    const entry = preview
    setFiles([])
    setFile(undefined)
    setFilesKey('')
    if (!entry) return
    let alive = true
    const id = `rebase-files:${crypto.randomUUID()}`
    fileGeneration.current++
    filesOffset.current = 0
    setMoreFiles(false)
    setFilesLoading(false)
    void api
      .gitGraphFiles(dialog.root, id, entry.sha, entry.parents[0] ?? null, 0, budget.gitGraphPage())
      .then((page) => {
        if (alive) {
          setFilesKey(previewKey)
          setFiles(page.files)
          setMoreFiles(page.hasMore)
          filesOffset.current = page.files.length
          setFile(page.files[0])
        }
      })
      .catch((error) => {
        if (alive) reportGitError(error, dialog.root, title)
      })
    return () => {
      alive = false
      fileGeneration.current++
      void api.gitCancelRead(id).catch(() => {})
      if (filesRequest.current) {
        void api.gitCancelRead(filesRequest.current).catch(() => {})
        filesRequest.current = ''
      }
    }
  }, [dialog.root, previewKey])
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (isCompositionKey(event)) return
      if (event.key !== 'Escape') return
      const { confirmReq, promptReq } = useUi.getState()
      if (confirmReq || promptReq || document.querySelector('[data-context-menu]')) return
      if (message || messageRequest.current || running) {
        blockEscapeDismissal(event)
        return
      }
      event.preventDefault()
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [message, onClose, running])
  const loadMoreFiles = async () => {
    const entry = preview
    if (!entry || filesLoading || filesRequest.current) return
    const version = fileGeneration.current
    const id = `rebase-more-files:${crypto.randomUUID()}`
    filesRequest.current = id
    setFilesLoading(true)
    try {
      const page = await api.gitGraphFiles(
        dialog.root,
        id,
        entry.sha,
        entry.parents[0] ?? null,
        filesOffset.current,
        budget.gitGraphPage(),
      )
      if (version !== fileGeneration.current) return
      filesOffset.current += page.files.length
      setFiles((current) =>
        [...current, ...page.files].slice(-budget.gitGraphPage() * budget.gitGraphPages()),
      )
      setMoreFiles(page.hasMore)
    } catch (error) {
      if (version === fileGeneration.current) reportGitError(error, dialog.root, title)
    } finally {
      if (filesRequest.current === id) filesRequest.current = ''
      if (version === fileGeneration.current) setFilesLoading(false)
    }
  }
  useEffect(
    () => () => {
      fileGeneration.current++
      if (filesRequest.current) void api.gitCancelRead(filesRequest.current).catch(() => {})
      if (messageRequest.current) {
        void api.gitCancelRead(messageRequest.current).catch(() => {})
        messageRequest.current = ''
      }
    },
    [],
  )
  const editMessage = async (target = messageTarget) => {
    const entry = target ? plan?.entries[target.index] : undefined
    if (!target || !entry || messageRequest.current) return
    const squashMessage =
      target.kind === 'squash' && plan
        ? formatSquashedCommitMessage(plan.entries, target.group)
        : null
    if (entry.message != null) {
      setMessage({ sha: entry.sha, value: entry.message, kind: target.kind })
      return
    }
    if (squashMessage != null) {
      setMessage({ sha: entry.sha, value: squashMessage, kind: 'squash' })
      return
    }
    const id = `rebase-message:${crypto.randomUUID()}`
    messageRequest.current = id
    setMessageLoading(true)
    try {
      const value = await api.gitRebaseMessage(dialog.root, id, entry.sha)
      if (messageRequest.current === id) setMessage({ sha: entry.sha, value, kind: 'commit' })
    } catch (error) {
      if (messageRequest.current === id) reportGitError(error, dialog.root, title)
    } finally {
      if (messageRequest.current === id) {
        messageRequest.current = ''
        setMessageLoading(false)
      }
    }
  }
  const messageFits = (value: string) => {
    if (!plan || !message) return false
    return rebasePlanFits({
      ...plan,
      entries: plan.entries.map((entry) =>
        entry.sha === message.sha
          ? {
              ...entry,
              action: message.kind === 'commit' ? 'reword' : entry.action,
              message: value,
            }
          : entry,
      ),
    })
  }
  const saveMessage = () => {
    if (!message?.value.trim() || !messageFits(message.value)) return
    const edited = message
    setPlan((current) =>
      current
        ? {
            ...current,
            entries: current.entries.map((entry) =>
              entry.sha === edited.sha
                ? {
                    ...entry,
                    action: edited.kind === 'commit' ? 'reword' : entry.action,
                    message: edited.value,
                  }
                : entry,
            ),
          }
        : current,
    )
    setMessage(null)
  }
  const submit = async () => {
    if (running || messageLoading || message || checkoutBranches === null) return
    if (dialog.action === 'interactive' && !canExecuteRebase) return
    if (
      !['cherry-pick', 'checkout', 'checkout-as'].includes(dialog.action) &&
      !(await useUi.getState().confirm({
        title,
        message:
          dialog.action === 'interactive'
            ? t('git.rebase.warning')
            : dialog.action === 'reset' && mode === 'hard'
              ? t('git.graph.hardConfirm', { sha: dialog.commit.sha.slice(0, 8) })
              : dialog.action === 'checkout'
                ? name
                  ? t('git.graph.checkoutBranchConfirm', { branch: name })
                  : t('git.graph.checkoutConfirm', { sha: dialog.commit.sha.slice(0, 8) })
                : t('git.graph.actionConfirm', {
                    action: title,
                    sha: dialog.commit.sha.slice(0, 8),
                    branch: dialog.branch,
                  }),
        danger: ['reset', 'recover', 'rebase', 'interactive'].includes(dialog.action),
      }))
    )
      return
    setRunning(true)
    const closeEarly = dialog.action === 'cherry-pick'
    if (closeEarly) onClose()
    const worktree =
      dialog.action !== 'tag' &&
      !(dialog.action === 'branch' && !checkout) &&
      !(dialog.action === 'reset' && mode !== 'hard')
    const trigger =
      dialog.action === 'cherry-pick'
        ? { condition: 'CHERRY_PICK' as const }
        : dialog.action === 'checkout' ||
            dialog.action === 'checkout-as' ||
            (dialog.action === 'branch' && checkout)
          ? { condition: 'CHECKOUT' as const }
          : undefined
    const ok = await branchMutation(
      dialog.root,
      dialog.action,
      () =>
        dialog.action === 'interactive'
          ? api.gitExecuteRebase(dialog.root, plan!)
          : api.gitHistoryAction(dialog.root, {
              action: dialog.action,
              sha: dialog.commit.sha,
              expectedHead: dialog.head,
              checkout,
              source:
                dialog.action === 'checkout' && checkoutTarget
                  ? {
                      kind: checkoutTarget.startsWith('remote:') ? 'remote' : 'local',
                      name: checkoutTarget.slice(checkoutTarget.indexOf(':') + 1),
                    }
                  : dialog.source,
              noCommit: !commitImmediately,
              includeSource: commitImmediately && includeSource,
              name: dialog.action === 'return' ? dialog.branch : name,
              mode,
              mainline: parent,
              identity: commitIdentity(dialog.root),
            }),
      worktree,
      true,
      undefined,
      trigger,
    )
    if (!closeEarly) setRunning(false)
    onChanged()
    if (ok && !closeEarly) onClose()
  }
  const entry = plan?.entries[selected]
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-5"
      data-shortcut-dialog
      onMouseDown={(event) =>
        dismissOnBackdrop(
          event,
          onClose,
          !running &&
            !message &&
            !messageLoading &&
            !useUi.getState().confirmReq &&
            !useUi.getState().promptReq,
        )
      }
    >
      <div
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={title}
        inert={message ? true : undefined}
        className={`flex max-h-[88vh] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup ${dialog.action === 'interactive' ? 'h-[680px] w-[1000px]' : 'w-[520px]'}`}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-3">
          <h2 className="flex-1 font-semibold min-w-0 truncate" title={title}>
            {title}
          </h2>
          <button
            onClick={onClose}
            disabled={running}
            aria-label={t('common.close')}
            className="shrink-0 rounded p-1 hover:bg-hover"
            data-tip={t('common.close')}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        {dialog.action === 'interactive' ? (
          <>
            <p className="px-4 py-2 text-xs text-warning">{t('git.rebase.warning')}</p>
            <RebaseCommitList
              entries={plan?.entries ?? []}
              selected={selectedIndices}
              disabled={running}
              onSelect={choose}
              onGroup={(indices) => {
                setSelected(indices[0])
                setSelectedIndices(new Set(indices))
                selectionAnchor.current = indices[0]
              }}
              onEditMessage={(indices) => {
                if (!plan) return
                void editMessage(rebaseMessageTarget(plan.entries, new Set(indices)))
              }}
              onAmend={(index, checked) => {
                setSelected(index)
                setSelectedIndices(new Set([index]))
                setPlan((current) =>
                  current
                    ? {
                        ...current,
                        entries: setRebaseEditAction(
                          current.entries,
                          index,
                          checked ? 'edit' : 'pick',
                        ),
                      }
                    : current,
                )
              }}
            />
            <div className="flex flex-wrap gap-1 border-b border-line px-3 py-2">
              <button
                className={settingsButton}
                disabled={running || !plan}
                onClick={restorePlan}
                data-tip={t('git.rebase.restore')}
              >
                <span className="min-w-0 truncate">{t('git.rebase.restore')}</span>
              </button>
              <button
                className={settingsButton}
                disabled={!messageTarget || running || messageLoading}
                onClick={() => void editMessage()}
                data-tip={t('git.rebase.message')}
              >
                <span className="min-w-0 truncate">{t('git.rebase.message')}</span>
              </button>
              <button
                className={settingsButton}
                disabled={running || !canApplySquash}
                data-tip={t('git.rebase.selectionBoundary')}
                onClick={squash}
              >
                <span className="min-w-0 truncate">{t('git.rebase.squash')}</span>
              </button>
              <button
                className={settingsButton}
                disabled={running || !canDrop}
                onClick={drop}
                data-tip={t('git.rebase.drop')}
              >
                <span className="min-w-0 truncate">{t('git.rebase.drop')}</span>
              </button>
              <button
                className={settingsButton}
                disabled={running || !moveUp}
                onClick={() => moveUp && applyMove(moveUp)}
                aria-label={t('git.rebase.moveUp')}
                data-tip={t('git.rebase.moveUp')}
              >
                <Icon name="arrow-up" size={12} />
              </button>
              <button
                className={settingsButton}
                disabled={running || !moveDown}
                onClick={() => moveDown && applyMove(moveDown)}
                aria-label={t('git.rebase.moveDown')}
                data-tip={t('git.rebase.moveDown')}
              >
                <Icon name="arrow-down" size={12} />
              </button>
            </div>
            {plan && !canExecuteRebase ? (
              <p role="alert" className="px-4 py-1 text-xs text-danger">
                {t('error.git.outputLimit')}
              </p>
            ) : null}
            <div className="git-dialog-preview flex min-h-0 min-w-0 flex-1">
              <div className="git-dialog-preview-sidebar flex w-[30%] min-w-0 shrink-0 flex-col border-r border-line-soft">
                <div className="select-text border-b border-line-soft p-3 text-xs">
                  <p className="git-label-two font-semibold" data-tip={previewTitle}>
                    {previewTitle?.split('\n', 1)[0]}
                  </p>
                  <p className="mt-2 break-all font-mono text-muted">{entry?.sha}</p>
                </div>
                <div className="min-h-0 flex-1 overflow-auto py-1">
                  {preview && filesKey === previewKey && (
                    <GitGraphFiles
                      files={files}
                      revision={preview.sha}
                      parent={preview.parents[0] ?? ''}
                      selected={file?.path ?? ''}
                      onSelect={(path) => setFile(files.find((item) => item.path === path))}
                    />
                  )}
                  {moreFiles ? (
                    <button
                      className="px-3 py-1 text-xs text-muted hover:text-fg"
                      disabled={filesLoading}
                      onClick={() => void loadMoreFiles()}
                    >
                      {t('git.graph.more')}
                    </button>
                  ) : null}
                </div>
              </div>
              {preview && previewFile && (
                <GitRevisionFilePreview
                  root={dialog.root}
                  sha={preview.sha}
                  parent={preview.parents[0] ?? null}
                  file={previewFile}
                />
              )}
            </div>
          </>
        ) : (
          <div className="min-h-0 overflow-auto space-y-3 p-4 text-sm">
            <p className="git-label-two break-words" title={dialog.commit.subject}>
              {dialog.commit.subject}
            </p>
            <p className="select-text break-all font-mono text-xs text-muted">
              {dialog.commit.sha}
            </p>
            {dialog.action === 'merge' && !running && (
              <GitMergePreview root={dialog.root} kind="commit" name={dialog.commit.sha} />
            )}
            {['tag', 'branch', 'checkout-as'].includes(dialog.action) ? (
              <label className="block text-xs text-muted">
                {t(dialog.action !== 'tag' ? 'git.graph.branchName' : 'git.graph.tagName')}
                <input
                  autoFocus
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className={`${settingsInput} mt-1`}
                />
              </label>
            ) : null}
            {dialog.action === 'checkout' && checkoutBranches && checkoutBranches.length > 0 ? (
              <Picker
                label={t('git.graph.branchName')}
                className={`${settingsPicker} w-full`}
                value={checkoutTarget}
                selectedFirst
                onPick={(id) => {
                  setCheckoutTarget(id)
                  const target = checkoutBranches.find(
                    (target) => `${target.kind}:${target.name}` === id,
                  )
                  setName(
                    target
                      ? target.kind === 'remote'
                        ? target.name.slice(target.name.indexOf('/') + 1)
                        : target.name
                      : '',
                  )
                }}
                disabled={running}
                options={checkoutBranches.map((target) => ({
                  id: `${target.kind}:${target.name}`,
                  label: target.name,
                }))}
              />
            ) : null}
            {dialog.action === 'checkout' && checkoutTarget.startsWith('remote:') ? (
              <label className="block text-xs text-muted">
                {t('git.graph.branchName')}
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className={`${settingsInput} mt-1`}
                  maxLength={200}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </label>
            ) : null}
            {dialog.action === 'branch' ? (
              <label className="flex items-center gap-2 text-xs">
                <Checkbox
                  label={t('git.graph.checkoutBranch')}
                  checked={checkout}
                  onChange={setCheckout}
                  disabled={running}
                />
                {t('git.graph.checkoutBranch')}
              </label>
            ) : null}
            {dialog.action === 'cherry-pick' ? (
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    label={t('git.pick.includeSource')}
                    checked={includeSource}
                    disabled={running || !commitImmediately}
                    onChange={setIncludeSource}
                  />
                  {t('git.pick.includeSource')}
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    label={t('git.pick.commitImmediately')}
                    checked={commitImmediately}
                    disabled={running}
                    onChange={setCommitImmediately}
                  />
                  {t('git.pick.commitImmediately')}
                </label>
              </div>
            ) : null}
            {dialog.action === 'reset' ? (
              <Picker
                label={t('git.graph.reset')}
                hideLabel
                value={mode}
                onPick={(value) => setMode(value as typeof mode)}
                disabled={running}
                className={`${settingsPicker} w-full`}
                options={(['soft', 'mixed', 'hard'] as const).map((id) => ({
                  id,
                  label: t(`git.graph.${id}`),
                }))}
              />
            ) : null}
            {dialog.commit.parents.length > 1 &&
            ['revert', 'cherry-pick'].includes(dialog.action) ? (
              <label className="block text-xs text-muted">
                {t('git.graph.mainline')}
                <Picker
                  label={t('git.graph.mainline')}
                  hideLabel
                  value={String(parent)}
                  onPick={(value) => setParent(Number(value))}
                  disabled={running}
                  className={`${settingsPicker} mt-1 w-full`}
                  options={dialog.commit.parents.map((sha, index) => ({
                    id: String(index + 1),
                    label: `${index + 1}: ${sha.slice(0, 8)}`,
                  }))}
                />
              </label>
            ) : null}
          </div>
        )}
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
          <button className={settingsButton} disabled={running} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.cancel')}>
              {t('common.cancel')}
            </span>
          </button>
          <button
            className={`${settingsButton} git-button-primary`}
            disabled={
              running ||
              checkoutBranches === null ||
              ((['tag', 'branch', 'checkout-as'].includes(dialog.action) ||
                (dialog.action === 'checkout' && checkoutTarget)) &&
                !name.trim()) ||
              (dialog.action === 'interactive' && (!canExecuteRebase || messageLoading))
            }
            onClick={() => void submit()}
          >
            <span
              className="min-w-0 truncate"
              title={dialog.action === 'interactive' ? t('git.rebase.execute') : title}
            >
              {dialog.action === 'interactive' ? t('git.rebase.execute') : title}
            </span>
          </button>
        </div>
      </div>
      {message ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/35 p-5">
          <div
            role="dialog"
            data-git-dialog
            aria-modal="true"
            aria-label={t('git.rebase.message')}
            className="flex w-[640px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-3">
              <h2
                className="min-w-0 flex-1 truncate font-semibold"
                data-tip={t('git.rebase.message')}
              >
                {t('git.rebase.message')}
              </h2>
              <button
                onClick={() => setMessage(null)}
                aria-label={t('common.close')}
                className="shrink-0 rounded p-1 hover:bg-hover"
                data-tip={t('common.close')}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            <div className="p-4">
              <textarea
                data-verbatim
                autoFocus
                aria-label={t('git.graph.message')}
                value={message.value}
                maxLength={budget.gitRebaseMessageBytes()}
                onChange={(event) => setMessage({ ...message, value: event.target.value })}
                className={`${settingsInput} h-[260px] resize-none font-mono`}
              />
              {!messageFits(message.value) ? (
                <p role="alert" className="mt-2 text-xs text-danger">
                  {t('error.git.outputLimit')}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
              <button className={settingsButton} onClick={() => setMessage(null)}>
                <span className="min-w-0 truncate" title={t('common.cancel')}>
                  {t('common.cancel')}
                </span>
              </button>
              <button
                className={`${settingsButton} git-button-primary`}
                disabled={!message.value.trim() || !messageFits(message.value)}
                onClick={saveMessage}
              >
                <span className="min-w-0 truncate" title={t('common.save')}>
                  {t('common.save')}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
