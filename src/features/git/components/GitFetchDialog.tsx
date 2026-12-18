import { useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitPreferences, type GitRepositoryRefs } from '../lib/ipc'
import { useT } from '../i18n'
import { branchMutation, useGit } from '../store/git'
import { reportGitError } from '../lib/gitErrors'
import { OperationOption, Row, settingsButton, settingsPicker } from './SettingsControls'
import { Picker } from './Picker'
import { useUi } from '../store/ui'
import { dismissOnBackdrop } from './dialogBackdrop'

export default function GitFetchDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT()
  const busy = useGit((state) => Boolean(state.busy))
  const [data, setData] = useState<GitRepositoryRefs | null>(null)
  const [options, setOptions] = useState<GitPreferences | null>(null)
  const [remote, setRemote] = useState('')
  const alive = useRef(true)
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    alive.current = true
    let disposed = false
    setData(null)
    setOptions(null)
    setRemote('')
    const id = `fetch-options:${crypto.randomUUID()}`
    void Promise.all([api.gitRepositoryRefs(root, id), api.gitProjectPreferences(root)])
      .then(([refs, preferences]) => {
        if (disposed) return
        setData(refs)
        setOptions(preferences)
        const upstream = refs.refs.find(
          (ref) => ref.kind === 'local' && ref.name === refs.current,
        )?.upstream
        setRemote(
          refs.remotes.find((item) => upstream?.startsWith(`${item.name}/`))?.name ??
            refs.remotes.find((item) => item.name === 'origin')?.name ??
            refs.remotes[0]?.name ??
            '',
        )
      })
      .catch((error) => {
        if (!disposed && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
    return () => {
      alive.current = false
      disposed = true
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root])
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
          expectedUrl: data.remotes.find((item) => item.name === remote)?.url ?? '',
        }),
      true,
      true,
      undefined,
      { condition: 'FETCH' },
    )
    void useGit.getState().loadProjectPreferences(root, true)
    if (success && alive.current) onClose()
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (useUi.getState().confirmReq || document.querySelector('[data-context-menu]')) return
      if (event.key === 'Escape' && !busy) {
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
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [busy, onClose])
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
            disabled={busy || !options || !remote}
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
