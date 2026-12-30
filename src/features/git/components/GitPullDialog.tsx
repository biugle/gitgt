import { defaultFetchRemote, readFetchOptions } from '../lib/gitFetch'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { errorCode, type GitRepositoryRefs, type GitPreferences } from '../lib/ipc'
import {
  branchOnRemote,
  branchesOnRemote,
  resolveRemoteChoice,
  expectedFetchUrl,
  watchRemoteChanges,
} from '../lib/remoteBranches'
import { useT } from '../i18n'
import { useGit } from '../store/git'
import { refreshRemote } from '../lib/refreshRemote'
import { reportGitError } from '../lib/gitErrors'
import { sanitizeGitText } from '../../../lib/redact'
import { Picker } from './Picker'
import { GitSyncDirection, pullDirection } from './GitSyncDirection'
import { Icon } from './Icon'
import { useDialogDismiss } from './useDialogDismiss'
import {
  OperationOption,
  Row,
  settingsButton,
  settingsInput,
  settingsPicker,
} from './SettingsControls'

export function GitPullDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT(),
    busy = useGit((s) => Boolean(s.busy))
  const [data, setData] = useState<GitRepositoryRefs | null>(null),
    [choice, setRemote] = useState<string>(),
    [branch, setBranch] = useState(''),
    [localChoice, setLocal] = useState<string>(),
    [loading, setLoading] = useState(true)
  const [options, setOptions] = useState<GitPreferences | null>(null)
  const request = useRef<ReturnType<typeof readFetchOptions> | null>(null),
    alive = useRef(true)
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  const remote = choice ?? ''
  const load = useCallback(
    async (preferred?: string) => {
      request.current?.cancel()
      const read = readFetchOptions(root)
      request.current = read
      setLoading(true)
      try {
        const [data, preferences] = await read.result
        if (request.current !== read) return
        setData(data)
        setOptions((current) => current ?? preferences)
        setRemote((current) =>
          resolveRemoteChoice(data.remotes, current, preferred, defaultFetchRemote(data)),
        )
        setLocal((value) => value ?? data.current)
      } catch (error) {
        if (request.current !== read) return
        setData(null)
        if (preferred !== undefined) setRemote(preferred)
        if (errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      } finally {
        if (request.current === read) {
          request.current = null
          setLoading(false)
        }
      }
    },
    [root],
  )
  useEffect(() => {
    alive.current = true
    setData(null)
    setOptions(null)
    setRemote(undefined)
    setLocal(undefined)
    setBranch('')
    void load()
    return () => {
      alive.current = false
      request.current?.cancel()
      request.current = null
    }
  }, [load])
  const branches = useMemo(() => branchesOnRemote(data, remote), [data, remote])
  const localRef = data?.refs.find((ref) => ref.kind === 'local' && ref.name === localChoice)
  const local = localRef?.name ?? ''
  const defaultBranch =
    [
      local,
      branchOnRemote(
        localRef?.upstream ?? '',
        remote,
        data?.remotes.map((r) => r.name),
      ),
    ].find((name) => branches.has(name)) ??
    branches.keys().next().value ??
    ''
  // A pruned manual selection must not turn into a different Pull on refresh.
  const selected = branch ? (branches.has(branch) ? branch : '') : defaultBranch
  const selectedRemote = data?.remotes.find((r) => r.name === remote)
  const refreshLabel = t(!data && !loading ? 'common.retry' : 'git.repo.fetchSelected')
  const preview =
    !loading && selectedRemote && selected && localRef?.sha
      ? pullDirection(remote, selected, localRef.name)
      : undefined
  const url = sanitizeGitText(selectedRemote?.url ?? '')
  const emptyRemote = data?.remotes.length === 0 ? t('error.git.noRemote') : ''
  const switchRemote = (name: string) => {
    setBranch('')
    setRemote(name)
  }
  useEffect(
    () =>
      watchRemoteChanges(root, choice, (preferred) => {
        if (preferred !== choice) setBranch('')
        void load(preferred)
      }),
    [root, choice, load],
  )
  const dismiss = useDialogDismiss(onClose, busy, dialog)
  const submit = async () => {
    if (!data || !options || busy || !preview || !selectedRemote || !localRef) return
    const ok = await useGit.getState().pullSelection(root, {
      remote,
      expectedUrl: expectedFetchUrl(selectedRemote),
      remoteBranch: selected,
      localBranch: localRef.name,
      expectedHead: data.head,
      expectedLocalHead: localRef.sha,
      expectedCurrent: data.current,
      options: {
        mergeAutoCommit: options.mergeAutoCommit,
        mergeLog: options.mergeLog,
        mergeNoFf: options.mergeNoFf,
        pullRebase: options.pullRebase,
      },
    })
    void useGit.getState().loadProjectPreferences(root, true)
    if (!alive.current) return
    if (ok) onClose()
    else {
      // Pull may have switched branches before the remote operation failed.
      const status = useGit.getState().statuses[root]
      if (status && (status.head !== data.head || status.branch !== data.current)) void load()
    }
  }
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4"
      onMouseDown={dismiss}
    >
      <div
        ref={dialog}
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={t('git.pull')}
        className="max-h-[calc(100vh-32px)] w-[680px] max-w-full overflow-auto rounded-dialog border border-line bg-bg shadow-dialog"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="px-4 py-3 text-md font-semibold min-w-0 truncate" title={t('git.pull')}>
          {t('git.pull')}
        </h2>
        <Row label={t('git.pull.repository')}>
          <div className="flex w-[420px] min-w-0 max-w-full items-center gap-2">
            <Picker
              label={t('git.pull.repository')}
              hideLabel
              className={`${settingsPicker} w-28 shrink-0`}
              value={remote}
              disabled={busy || loading || !data?.remotes.length}
              onPick={switchRemote}
              options={(data?.remotes ?? []).map((r) => ({ id: r.name, label: r.name }))}
            />
            <input
              className={`${settingsInput} min-w-0 flex-1`}
              aria-label={t('git.settings.remoteUrl')}
              title={url || emptyRemote}
              placeholder={emptyRemote}
              readOnly
              value={url}
            />
          </div>
        </Row>
        <Row label={t('git.pull.remoteBranch')}>
          <div className="flex items-center gap-2">
            <Picker
              label={t('git.pull.remoteBranch')}
              searchable
              selectedFirst
              hideLabel
              className={`${settingsPicker} w-52`}
              value={selected}
              disabled={busy || loading || !branches.size}
              onPick={setBranch}
              options={Array.from(branches.keys(), (id) => ({ id, label: id }))}
            />
            <button
              className={settingsButton}
              aria-label={t('git.refreshTip')}
              data-tip={refreshLabel}
              disabled={busy || loading || (!!data && (!selectedRemote || !options))}
              title={refreshLabel}
              onClick={() =>
                void (async () => {
                  if (!data) return load()
                  if (!selectedRemote || !options) return
                  await refreshRemote(root, selectedRemote, options)
                  if (alive.current) await load()
                })()
              }
            >
              <Icon name="refresh" size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </Row>
        <Row label={t('git.pull.localBranch')}>
          <Picker
            label={t('git.pull.localBranch')}
            searchable
            selectedFirst
            hideLabel
            className={`${settingsPicker} w-52`}
            value={local}
            disabled={busy || loading}
            onPick={setLocal}
            options={(data?.refs ?? [])
              .filter((r) => r.kind === 'local')
              .map((r) => ({ id: r.name, label: r.name }))}
          />
        </Row>
        <fieldset
          className="mx-4 mt-3 rounded-control border border-line px-3 py-2"
          disabled={busy || loading || !options}
        >
          <legend className="px-1 text-xs text-muted">{t('git.operationOptions')}</legend>
          {(['mergeAutoCommit', 'mergeLog', 'mergeNoFf'] as const).map((key) => (
            <OperationOption
              key={key}
              label={t(`git.settings.${key}`)}
              checked={options?.[key] ?? false}
              disabled={busy || loading || !options}
              onChange={(value) =>
                setOptions((current) => (current ? { ...current, [key]: value } : current))
              }
            />
          ))}
          <OperationOption
            label={t('git.pull.rebase')}
            checked={options?.pullRebase ?? false}
            onChange={(value) =>
              setOptions((current) => (current ? { ...current, pullRebase: value } : current))
            }
          />
        </fieldset>
        <div className="flex items-center justify-end gap-2 px-4 py-3">
          {preview && <GitSyncDirection preview={preview} />}
          <button className={`${settingsButton} shrink-0`} disabled={busy} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.cancel')}>
              {t('common.cancel')}
            </span>
          </button>
          <button
            className={`${settingsButton} shrink-0 git-button-primary`}
            data-tip={preview?.tip}
            aria-description={preview?.tip}
            disabled={busy || !options || !preview}
            onClick={() => void submit()}
          >
            <span className="pointer-events-none min-w-0 truncate" title={t('common.ok')}>
              {t('common.ok')}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
