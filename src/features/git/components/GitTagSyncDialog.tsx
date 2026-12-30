import { useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitRemote, type GitTagSyncChange } from '../lib/ipc'
import { expectedFetchUrl } from '../lib/remoteBranches'
import { useT } from '../i18n'
import { branchMutation, useGit } from '../store/git'
import { reportGitError } from '../lib/gitErrors'
import { GitDestructiveList } from './GitDestructiveList'
import { GitToolDialog } from './GitToolDialog'
import { Picker } from './Picker'
import { Row, settingsButton, settingsPicker } from './SettingsControls'

export default function GitTagSyncDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT()
  const busy = useGit((state) => Boolean(state.busy))
  const [listing, setListing] = useState<{ root: string; items: GitRemote[] } | null>(null)
  const remotes = listing?.root === root ? listing.items : []
  const [remote, setRemote] = useState('')
  const [loadingRemotes, setLoadingRemotes] = useState(true)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [previewRevision, setPreviewRevision] = useState(0)
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.gitTagSyncPreview>> | null>(
    null,
  )
  const [running, setRunning] = useState(false)
  const runningRef = useRef(false)
  const expectedUrl = expectedFetchUrl(remotes.find((item) => item.name === remote))

  useEffect(() => {
    let alive = true
    const requestId = `tag-sync-remotes:${crypto.randomUUID()}`
    setListing(null)
    setRemote('')
    setLoadingRemotes(true)
    void api
      .gitRemotes(root, requestId)
      .then((items) => {
        if (!alive) return
        setListing({ root, items })
        setRemote(items.find((item) => item.name === 'origin')?.name ?? items[0]?.name ?? '')
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
      .finally(() => {
        if (alive) setLoadingRemotes(false)
      })
    return () => {
      alive = false
      void api.gitCancelRead(requestId).catch(() => {})
    }
  }, [root])

  useEffect(() => {
    if (!remote || !expectedUrl) {
      setPreview(null)
      setLoadingPreview(false)
      return
    }
    let alive = true
    const requestId = `tag-sync:${crypto.randomUUID()}`
    setPreview(null)
    setLoadingPreview(true)
    void api
      .gitTagSyncPreview(root, remote, expectedUrl, requestId)
      .then((value) => {
        if (alive) setPreview(value)
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
      .finally(() => {
        if (alive) setLoadingPreview(false)
      })
    return () => {
      alive = false
      void api.gitCancelRead(requestId).catch(() => {})
    }
  }, [root, remote, expectedUrl, previewRevision])

  const execute = async () => {
    if (
      runningRef.current ||
      !preview ||
      !expectedUrl ||
      loadingPreview ||
      busy ||
      preview.added + preview.updated + preview.removed === 0
    )
      return
    runningRef.current = true
    setRunning(true)
    let previewExpired = false
    const success = await branchMutation(
      root,
      'fetch-tags',
      async () => {
        try {
          return await api.gitTagSyncExecute(root, remote, expectedUrl, preview.fingerprint)
        } catch (error) {
          previewExpired = errorCode(error) === 'git.tagSyncChanged'
          throw error
        }
      },
      true,
    )
    runningRef.current = false
    setRunning(false)
    if (success) onClose()
    else if (previewExpired) setPreviewRevision((value) => value + 1)
  }

  const changeDetail = (change: GitTagSyncChange) => ({
    label: t(
      change.action === 'added'
        ? 'git.tags.syncAdded'
        : change.action === 'updated'
          ? 'git.tags.syncUpdated'
          : 'git.tags.syncRemoved',
      { name: change.name },
    ),
    tone: change.action,
  })
  const changeCount = preview ? preview.added + preview.updated + preview.removed : 0
  return (
    <GitToolDialog
      title={t('git.tags.sync')}
      onClose={onClose}
      busy={running}
      size="list"
      scroll={false}
      footer={
        <button
          className={`${settingsButton} git-button-primary`}
          disabled={
            busy || running || loadingRemotes || loadingPreview || !expectedUrl || !changeCount
          }
          onClick={() => void execute()}
          title={t('git.tags.sync')}
        >
          {t('git.tags.sync')}
        </button>
      }
    >
      <Row label={t('git.tags.syncRemote')}>
        <Picker
          label={t('git.tags.syncRemote')}
          hideLabel
          className={`${settingsPicker} w-52`}
          value={remote}
          disabled={busy || running || loadingRemotes || remotes.length < 2}
          onPick={setRemote}
          options={remotes.map((item) => ({ id: item.name, label: item.name }))}
        />
      </Row>
      <p className="rounded border border-accent/25 bg-accent/5 px-3 py-2 text-sm leading-relaxed text-fg">
        {t('git.tags.syncLocalOnly')}
      </p>
      {loadingRemotes || loadingPreview ? (
        <p role="status" className="text-muted">
          {t('diff.loading')}
        </p>
      ) : !remotes.length ? (
        <p role="status" className="text-muted">
          {t('error.git.noRemote')}
        </p>
      ) : preview ? (
        <>
          <p className="text-sm leading-relaxed text-fg/85">
            {t('git.tags.syncSummary', {
              remote: preview.remote,
              remoteCount: preview.remoteCount,
              added: preview.added,
              updated: preview.updated,
              removed: preview.removed,
            })}
          </p>
          {changeCount ? (
            <GitDestructiveList
              label={t('git.tags.sync')}
              details={preview.changes.map(changeDetail)}
              omitted={preview.omitted.map(changeDetail)}
              className="min-h-0 max-h-[34vh] flex-1"
            />
          ) : (
            <p role="status" className="text-muted">
              {t('git.tags.syncNoChanges')}
            </p>
          )}
        </>
      ) : null}
    </GitToolDialog>
  )
}
