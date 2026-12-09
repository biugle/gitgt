import { useEffect, useState } from 'react'
import { api, errorCode, type GitCleanupKind, type GitCleanupPreview } from '../lib/ipc'
import { branchMutation, useGit } from '../store/git'
import { useT } from '../i18n'
import { reportGitError } from '../lib/gitErrors'
import { GitToolDialog } from './GitToolDialog'
import { Checkbox } from './Checkbox'
import { settingsButton } from './SettingsControls'
import { EmphasizedText } from './EmphasizedText'
export default function GitCleanupDialog({
  root,
  kind,
  onClose,
  onChanged,
}: {
  root: string
  kind: GitCleanupKind
  onClose: () => void
  onChanged?: () => void
}) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy))
  const [preview, setPreview] = useState<GitCleanupPreview | null>(null)
  const [force, setForce] = useState(false),
    [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const title = t(
    kind === 'stashes' ? 'git.clearStash' : kind === 'tags' ? 'git.clearTags' : 'git.clearBranches',
  )
  useEffect(() => {
    const id = `cleanup:${crypto.randomUUID()}`
    let alive = true
    setLoading(true)
    setPreview(null)
    void api
      .gitCleanupPreview(root, kind, force, id)
      .then((value) => {
        if (alive) setPreview(value)
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, kind, force])
  const execute = async () => {
    if (!preview || loading || running || busy) return
    setRunning(true)
    try {
      if (await branchMutation(root, title, () => api.gitCleanupExecute(root, preview), true)) {
        onChanged?.()
        onClose()
      }
    } finally {
      setRunning(false)
    }
  }
  return (
    <GitToolDialog
      title={title}
      onClose={onClose}
      busy={running}
      footer={
        <button
          className={`${settingsButton} text-danger`}
          disabled={busy || running || loading || !preview?.count}
          onClick={() => void execute()}
          title={title}
        >
          {title}
        </button>
      }
    >
      <p className="text-warning select-text">{root}</p>
      <p>
        <EmphasizedText
          text={t('git.cleanup.confirm', { count: preview?.count ?? 0 })}
          emphasis={[{ value: String(preview?.count ?? 0), className: 'font-bold text-danger' }]}
        />
      </p>
      {kind === 'branches' ? (
        <label className="flex items-center gap-2">
          <Checkbox
            checked={force}
            label={t('git.cleanup.forceBranches')}
            disabled={running || loading}
            onChange={setForce}
          />
          {t('git.cleanup.forceBranches')}
        </label>
      ) : null}
      {loading ? (
        <p role="status">{t('diff.loading')}</p>
      ) : (
        <>
          <pre className="whitespace-pre-wrap break-words select-text">
            {preview?.names.join('\n')}
          </pre>
          {preview?.protected.length ? (
            <p className="text-muted select-text">
              {t('git.cleanup.protected')}: {preview.protected.join(', ')}
            </p>
          ) : null}
          {kind === 'branches' && !force && preview?.unmerged ? (
            <p className="text-warning">
              <EmphasizedText
                text={t('git.cleanup.unmerged', { count: preview.unmerged })}
                emphasis={[{ value: String(preview.unmerged), className: 'font-bold text-danger' }]}
              />
            </p>
          ) : null}
        </>
      )}
    </GitToolDialog>
  )
}
