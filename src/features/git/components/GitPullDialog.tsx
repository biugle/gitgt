import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitRepositoryRefs, type GitPreferences } from '../lib/ipc'
import { useT } from '../i18n'
import { useGit, branchMutation } from '../store/git'
import { useUi } from '../store/ui'
import { reportGitError } from '../lib/gitErrors'
import { sanitizeGitText } from '../../../lib/redact'
import { Picker } from './Picker'
import { Icon } from './Icon'
import { dismissOnBackdrop } from './dialogBackdrop'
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
    [remote, setRemote] = useState(''),
    [branch, setBranch] = useState(''),
    [local, setLocal] = useState(''),
    [loading, setLoading] = useState(false)
  const [options, setOptions] = useState<GitPreferences | null>(null)
  const request = useRef(''),
    alive = useRef(true)
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  const load = useCallback(async () => {
    if (request.current) void api.gitCancelRead(request.current).catch(() => {})
    const id = `pull:${crypto.randomUUID()}`
    request.current = id
    setLoading(true)
    try {
      const [data, preferences] = await Promise.all([
        api.gitRepositoryRefs(root, id),
        api.gitProjectPreferences(root),
      ])
      if (request.current !== id) return
      setData(data)
      setOptions((current) => current ?? preferences)
      setRemote((value) =>
        data.remotes.some((r) => r.name === value)
          ? value
          : (data.remotes.find((r) => r.name === 'origin')?.name ?? data.remotes[0]?.name ?? ''),
      )
      setLocal((value) =>
        data.refs.some((r) => r.kind === 'local' && r.name === value) ? value : data.current,
      )
    } catch (error) {
      if (request.current === id && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root)
    } finally {
      if (request.current === id) {
        request.current = ''
        setLoading(false)
      }
    }
  }, [root])
  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
      if (request.current) void api.gitCancelRead(request.current).catch(() => {})
      request.current = ''
    }
  }, [load])
  const branches =
    data?.refs
      .filter((r) => r.kind === 'remote' && r.name.startsWith(`${remote}/`))
      .map((r) => r.name.slice(remote.length + 1)) ?? []
  const selected = branches.includes(branch)
    ? branch
    : branches.includes(local)
      ? local
      : (branches[0] ?? '')
  const url = data?.remotes.find((r) => r.name === remote)?.url ?? ''
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (useUi.getState().confirmReq || document.querySelector('[data-context-menu]')) return
      if (
        event.key === 'Escape' &&
        !busy &&
        !useUi.getState().confirmReq &&
        !document.querySelector('[data-context-menu]')
      ) {
        event.preventDefault()
        onClose()
      }
      if (event.key === 'Tab') {
        const nodes = [
          ...(dialog.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled)',
          ) ?? []),
        ].filter((node) => node.getClientRects().length)
        if (event.shiftKey && document.activeElement === nodes[0]) {
          event.preventDefault()
          nodes.at(-1)?.focus()
        } else if (!event.shiftKey && document.activeElement === nodes.at(-1)) {
          event.preventDefault()
          nodes[0]?.focus()
        }
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [busy, onClose])
  const submit = async () => {
    if (!data || !options || busy || loading || !selected) return
    const localHead = data.refs.find((r) => r.kind === 'local' && r.name === local)?.sha
    if (!localHead) return
    const ok = await useGit.getState().pullSelection(root, {
      remote,
      expectedUrl: url,
      remoteBranch: selected,
      localBranch: local,
      expectedHead: data.head,
      expectedLocalHead: localHead,
      expectedCurrent: data.current,
      options: {
        mergeAutoCommit: options.mergeAutoCommit,
        mergeLog: options.mergeLog,
        mergeNoFf: options.mergeNoFf,
        pullRebase: options.pullRebase,
      },
    })
    void useGit.getState().loadProjectPreferences(root, true)
    if (ok && alive.current) onClose()
  }
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4"
      onMouseDown={(event) => dismissOnBackdrop(event, onClose, !busy)}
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
              disabled={busy || loading}
              onPick={setRemote}
              options={(data?.remotes ?? []).map((r) => ({ id: r.name, label: r.name }))}
            />
            <input
              className={`${settingsInput} min-w-0 flex-1`}
              aria-label={t('git.settings.remoteUrl')}
              title={sanitizeGitText(url)}
              readOnly
              value={sanitizeGitText(url)}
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
              disabled={busy || loading}
              onPick={setBranch}
              options={branches.map((id) => ({ id, label: id }))}
            />
            <button
              className={settingsButton}
              aria-label={t('git.refreshTip')}
              data-tip={t('git.refreshTip')}
              disabled={busy || loading}
              title={t('git.refreshTip')}
              onClick={() =>
                void (async () => {
                  await branchMutation(
                    root,
                    'fetch',
                    () => api.gitFetch(root),
                    false,
                    true,
                    undefined,
                    { condition: 'FETCH' },
                  )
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
        <div className="flex justify-end gap-2 px-4 py-3">
          <button className={settingsButton} disabled={busy} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.cancel')}>
              {t('common.cancel')}
            </span>
          </button>
          <button
            className={`${settingsButton} git-button-primary`}
            disabled={busy || loading || !options || !selected || !local}
            onClick={() => void submit()}
          >
            <span className="min-w-0 truncate" title={t('common.ok')}>
              {t('common.ok')}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
