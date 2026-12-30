import { defaultFetchRemote, readFetchOptions } from '../lib/gitFetch'
import { expectedFetchUrl } from '../lib/remoteBranches'
import { useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitPreferences, type GitRepositoryRefs } from '../lib/ipc'
import { useT } from '../i18n'
import { branchMutation, useGit } from '../store/git'
import { reportGitError } from '../lib/gitErrors'
import { OperationOption, Row, settingsButton, settingsPicker } from './SettingsControls'
import { Picker } from './Picker'
import { useDialogDismiss } from './useDialogDismiss'

export default function GitFetchDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT()
  const busy = useGit((state) => Boolean(state.busy))
  const [data, setData] = useState<GitRepositoryRefs | null>(null)
  const [options, setOptions] = useState<GitPreferences | null>(null)
  const [remote, setRemote] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const alive = useRef(true)
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    alive.current = true
    let disposed = false
    setData(null)
    setOptions(null)
    setRemote('')
    setFailed(false)
    const request = readFetchOptions(root)
    void request.result
      .then(([refs, preferences]) => {
        if (disposed) return
        setData(refs)
        setOptions(preferences)
        setRemote(defaultFetchRemote(refs))
      })
      .catch((error) => {
        if (disposed) return
        setFailed(true)
        if (errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
    return () => {
      alive.current = false
      disposed = true
      request.cancel()
    }
  }, [root, attempt])
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  const submit = async () => {
    if (!data || !options || busy || !remote) return
    const success = await branchMutation(
      root,
      'fetch',
      () =>
        api.gitFetch(root, {
          allRemotes: options.fetchAllRemotes,
          prune: options.fetchPrune,
          storeTags: options.fetchTags,
          remote,
          expectedUrl: expectedFetchUrl(data.remotes.find((item) => item.name === remote)),
        }),
      true,
      true,
      undefined,
      { condition: 'FETCH' },
    )
    void useGit.getState().loadProjectPreferences(root, true)
    if (success && alive.current) onClose()
  }
  const dismiss = useDialogDismiss(onClose, busy, dialog)
  const submitLabel = t(failed ? 'common.retry' : 'common.ok')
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
        aria-label={t('git.fetchBranch')}
        className="max-h-[calc(100vh-32px)] w-[640px] max-w-full overflow-auto rounded-dialog border border-line bg-bg shadow-dialog"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2
          className="px-4 py-3 text-md font-semibold min-w-0 truncate"
          title={t('git.fetchBranch')}
        >
          {t('git.fetchBranch')}
        </h2>
        <fieldset className="m-0 space-y-1 border-0 px-4 py-2" disabled={busy || !options}>
          {(
            [
              ['fetchAllRemotes', 'git.fetch.all'],
              ['fetchPrune', 'git.fetch.prune'],
              ['fetchTags', 'git.fetch.tags'],
            ] as const
          ).map(([key, label]) => (
            <OperationOption
              key={key}
              label={t(label)}
              checked={options?.[key] ?? false}
              onChange={(value) =>
                setOptions((current) => (current ? { ...current, [key]: value } : current))
              }
            />
          ))}
        </fieldset>
        {options && !options.fetchAllRemotes && data && data.remotes.length > 1 ? (
          <Row label={t('git.pull.repository')}>
            <Picker
              label={t('git.pull.repository')}
              hideLabel
              className={`${settingsPicker} w-52`}
              value={remote}
              disabled={busy}
              onPick={setRemote}
              options={data.remotes.map((item) => ({ id: item.name, label: item.name }))}
            />
          </Row>
        ) : null}
        {data && !data.remotes.length ? (
          <p className="px-4 py-2 text-sm text-muted">{t('error.git.noRemote')}</p>
        ) : null}
        <div className="flex justify-end gap-2 px-4 py-3">
          <button className={settingsButton} disabled={busy} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.cancel')}>
              {t('common.cancel')}
            </span>
          </button>
          <button
            className={`${settingsButton} git-button-primary`}
            disabled={busy || (!failed && (!options || !remote))}
            onClick={() => (failed ? setAttempt((count) => count + 1) : void submit())}
          >
            <span className="min-w-0 truncate" title={submitLabel}>
              {submitLabel}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
