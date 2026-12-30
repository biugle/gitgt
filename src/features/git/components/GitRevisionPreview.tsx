import { lazy, Suspense, useEffect, useState } from 'react'
import { useT } from '../i18n'
import { reportGitError } from '../lib/gitErrors'
import { isImagePath } from '../lib/gitImages'
import { api, errorCode, type GitFile } from '../lib/ipc'
import { GitPatchPreview } from './GitPatchPreview'
import { GitFilePreviewTitle } from './GitFilePreviewTitle'
import { useGitWhitespace, type GitWhitespace } from './useGitWhitespace'
import { settingsButton } from './SettingsControls'

const GitImagePreview = lazy(() => import('./GitImagePreview'))
type Revision = { root: string; sha: string; parent: string | null; rel: string }

/** Stash and rebase share the file title and the same read-only preview. */
export function GitRevisionFilePreview({
  file,
  ...revision
}: Omit<Revision, 'rel'> & { file: GitFile }) {
  const whitespace = useGitWhitespace(!isImagePath(file.path))
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex h-7 shrink-0 items-center gap-2 border-b border-line-soft px-2">
        <GitFilePreviewTitle file={file} />
        {whitespace.control}
      </div>
      <GitRevisionPreview {...revision} rel={file.path} whitespace={whitespace} />
    </div>
  )
}

/** File history and stashes request just one preview for the selected revision. */
export function GitRevisionPreview({
  whitespace,
  ...props
}: Revision & { whitespace: GitWhitespace }) {
  if (isImagePath(props.rel))
    return (
      <Suspense fallback={null}>
        <GitImagePreview {...props} />
      </Suspense>
    )
  const { root, sha, parent, rel } = props
  return (
    <TextPreview
      key={[root, sha, parent, rel, whitespace.enabled].join('\0')}
      {...props}
      whitespace={whitespace}
    />
  )
}

function TextPreview({
  root,
  sha,
  parent,
  rel,
  whitespace,
}: Revision & { whitespace: GitWhitespace }) {
  const t = useT()
  const [attempt, setAttempt] = useState(0)
  const [diff, setDiff] = useState<
    Awaited<ReturnType<typeof api.gitGraphDiff>> | 'cancelled' | 'failed'
  >()
  useEffect(() => {
    let alive = true
    const id = `file-diff:${crypto.randomUUID()}`
    void api
      .gitGraphDiff(root, id, sha, parent, rel, whitespace.enabled)
      .then((result) => {
        if (alive) setDiff(result)
      })
      .catch((error) => {
        if (!alive) return
        if (errorCode(error) === 'git.readCancelled') setDiff('cancelled')
        else {
          setDiff('failed')
          reportGitError(error, root)
        }
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, sha, parent, rel, attempt, whitespace.enabled])
  if (typeof diff === 'string')
    return (
      <div className="m-auto flex items-center gap-2 text-xs" role="status">
        <span className={diff === 'failed' ? 'text-danger' : 'text-muted'}>
          {t(diff === 'failed' ? 'error.git.readFailed' : 'error.git.readCancelled')}
        </span>
        <button
          type="button"
          className={settingsButton}
          onClick={() => {
            setDiff(undefined)
            setAttempt((value) => value + 1)
          }}
        >
          {t('common.retry')}
        </button>
      </div>
    )
  if (!diff || diff.binary)
    return (
      <span className="m-auto text-xs text-muted" role="status">
        {t(diff ? 'diff.binary' : 'diff.loading')}
      </span>
    )
  return (
    <GitPatchPreview
      patch={diff.patch}
      skipped={diff.truncated}
      onShowWhitespace={whitespace.showAll}
    />
  )
}
