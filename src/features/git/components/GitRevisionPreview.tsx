import { GitBlameView } from './GitBlameView'
import { usePreviewSyntax } from './usePreviewSyntax'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useT } from '../i18n'
import { reportGitError } from '../lib/gitErrors'
import { isImagePath } from '../lib/gitImages'
import { api, errorCode, type GitFile, type PreviewFormat } from '../lib/ipc'
import { GitPatchPreview } from './GitPatchPreview'
import { GitPreviewHeading, usePreviewFormatEnabled } from './GitFilePreviewTitle'
import { GitDiffPicker, useDiffLayout, type DiffView } from './GitDiffPicker'
import { useGitWhitespace, type GitWhitespace } from './useGitWhitespace'
import { settingsButton } from './SettingsControls'

const GitImagePreview = lazy(() => import('./GitImagePreview'))
type Revision = {
  onFormat?: (format?: PreviewFormat) => void
  deleted?: boolean
  onNavigate?: () => void
  root: string
  sha: string
  parent: string | null
  rel: string
}

/** Stash and rebase share the file title and the same read-only preview. */
export function GitRevisionFilePreview({
  file,
  ...revision
}: Omit<Revision, 'rel'> & { file: GitFile }) {
  const [format, setFormat] = useState<PreviewFormat>()
  const [mode, setMode] = useState<DiffView>('unified')
  const diffLayout = useDiffLayout(mode)
  const syntax = usePreviewSyntax(
    isImagePath(file.path) ? undefined : file.path,
    revision.root,
    revision.sha,
    revision.parent,
    mode,
  )
  const whitespace = useGitWhitespace(!isImagePath(file.path) && mode !== 'blame')
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex h-7 shrink-0 items-center gap-2 border-b border-line-soft px-2">
        <GitPreviewHeading file={file} format={format} syntax={syntax.control} />
        {whitespace.control}
        {!isImagePath(file.path) && (
          <GitDiffPicker direction={diffLayout.direction} value={mode} onPick={setMode} />
        )}
      </div>
      <GitRevisionPreview
        layout={diffLayout.patch}
        highlightPath={syntax.path}
        mode={mode}
        {...revision}
        onFormat={setFormat}
        deleted={file.status === 'D'}
        rel={file.path}
        whitespace={whitespace}
      />
    </div>
  )
}

/** File history and stashes request just one preview for the selected revision. */
export function GitRevisionPreview({
  whitespace,
  mode,
  ...props
}: Revision & {
  whitespace: GitWhitespace
  mode: DiffView
  layout: ReturnType<typeof useDiffLayout>['patch']
  highlightPath?: string
}) {
  if (isImagePath(props.rel))
    return (
      <Suspense fallback={null}>
        <GitImagePreview {...props} />
      </Suspense>
    )
  const { root, sha, parent, rel } = props
  return (
    <TextPreview
      mode={mode}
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
  highlightPath,
  layout,
  deleted,
  onFormat,
  onNavigate,
  mode,
  whitespace,
}: Revision & {
  whitespace: GitWhitespace
  mode: DiffView
  layout: ReturnType<typeof useDiffLayout>['patch']
  highlightPath?: string
}) {
  const t = useT()
  const showEncoding = usePreviewFormatEnabled()
  const [attempt, setAttempt] = useState(0)
  const [diff, setDiff] = useState<
    Awaited<ReturnType<typeof api.gitGraphDiff>> | 'cancelled' | 'failed'
  >()
  useEffect(() => {
    let alive = true
    const id = `file-diff:${crypto.randomUUID()}`
    void api
      .gitGraphDiff(root, id, sha, parent, rel, whitespace.enabled, showEncoding)
      .then((result) => {
        if (!alive) return
        setDiff(result)
        if (showEncoding && !result.binary && !result.truncated)
          onFormat?.({ encoding: result.encoding, eol: result.eol })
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
      onFormat?.(undefined)
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, sha, parent, rel, attempt, whitespace.enabled, showEncoding, onFormat])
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
  if (mode === 'blame')
    return (
      <GitBlameView
        root={root}
        rel={rel}
        sha={deleted ? parent : sha}
        changedSide={deleted ? 'old' : 'new'}
        patch={diff.patch}
        patchTruncated={diff.truncated}
        highlight={!!highlightPath}
        onNavigate={onNavigate}
      />
    )
  return (
    <GitPatchPreview
      highlightPath={highlightPath}
      {...layout}
      patch={diff.patch}
      skipped={diff.truncated}
      onShowWhitespace={whitespace.showAll}
    />
  )
}
