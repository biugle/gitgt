import { useEffect, useState } from 'react'
import { BranchReview } from './BranchReview'
import { api, errorCode, type GitCleanupKind, type GitCleanupPreview } from '../lib/ipc'
import { branchMutation, useGit } from '../store/git'
import { useT } from '../i18n'
import { reportGitError } from '../lib/gitErrors'
import { GitToolDialog } from './GitToolDialog'
import { Checkbox } from './Checkbox'
import { settingsButton } from './SettingsControls'
import { EmphasizedText } from './EmphasizedText'
import { GitDestructiveList } from './GitDestructiveList'
export default function GitCleanupDialog({
  root,
  kind,
  onClose,
  onChanged,
}: {
  root: string
  kind: GitCleanupKind | 'organize'
  onClose: () => void
  onChanged?: () => void
}) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy))
  const [preview, setPreview] = useState<GitCleanupPreview | null>(null)
  const [force, setForce] = useState(false),
    [loading, setLoading] = useState(true)
  const [target, setTarget] = useState('')
  const [revision, refresh] = useState(0)
  const [running, setRunning] = useState(false)
  const title =
    kind === 'organize'
      ? t('分支整理')
      : t(
          kind === 'stashes'
            ? 'git.clearStash'
            : kind === 'tags'
              ? 'git.clearTags'
              : 'git.clearBranches',
        )
  useEffect(() => {
    const id = `cleanup:${crypto.randomUUID()}`
    let alive = true
    setLoading(true)
    setPreview(null)
    void api
      .gitCleanupPreview(
        root,
        kind === 'organize' ? 'branches' : kind,
        force,
        id,
        kind === 'organize',
        target || undefined,
      )
      .then((value) => {
        if (alive) setPreview(value)
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') {
          reportGitError(error, root)
          if (target) setTarget('')
        }
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, kind, force, target, revision])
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
  if (kind === 'organize')
    return (
      <BranchReview
        key={revision}
        onBase={setTarget}
        root={root}
        title={title}
        onClose={onClose}
        preview={preview}
        loading={loading}
        busy={busy || running}
        execute={async (selected, force, deleteRemote) => {
          if (!preview || busy || running) return
          setRunning(true)
          try {
            const plan = { ...preview, branches: undefined, remoteBases: undefined }
            if (
              await branchMutation(
                root,
                title,
                () => api.gitCleanupExecute(root, { ...plan, selected, force, deleteRemote }),
                true,
              )
            ) {
              onChanged?.()
              onClose()
            } else {
              onChanged?.()
              refresh(revision + 1)
            }
          } finally {
            setRunning(false)
          }
        }}
      />
    )
  return (
    <GitToolDialog
      title={title}
      onClose={onClose}
      busy={running}
      size="list"
      scroll={false}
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
      <p className="break-all font-medium text-warning" title={root}>
        {root}
      </p>
      <p className="rounded border border-danger/25 bg-danger/5 px-3 py-2 text-sm leading-relaxed text-fg">
        <EmphasizedText
          text={t('git.cleanup.confirm', { count: preview?.count ?? 0 })}
          emphasis={[{ value: String(preview?.count ?? 0), className: 'font-bold text-danger' }]}
        />
      </p>
      {kind === 'branches' ? (
        <label className="flex cursor-pointer items-center gap-2 font-medium text-danger">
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
          {preview && preview.count > preview.names.length ? (
            <p className="text-2xs leading-relaxed text-muted" data-cleanup-preview>
              <EmphasizedText
                text={t('git.cleanup.preview', {
                  shown: preview.names.length,
                  count: preview.count,
                })}
                emphasis={[
                  { value: String(preview.names.length), className: 'font-semibold text-danger' },
                  { value: String(preview.count), className: 'font-semibold text-danger' },
                ]}
              />
            </p>
          ) : null}
          {preview?.names.length ? (
            <GitDestructiveList
              label={title}
              details={preview.names}
              omitted={preview.omittedNames}
              className="max-h-[34vh] flex-1"
            />
          ) : null}
          {preview?.protected.length ? (
            <p
              className="min-w-0 truncate text-2xs text-muted"
              title={`${t('git.cleanup.protected')}: ${preview.protected.join(', ')}`}
            >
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
