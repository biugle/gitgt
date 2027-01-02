import { HistoryTitle } from './GitFilePreviewTitle'
import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { absoluteTime } from '../lib/format'
import { api, errorText, type LineHistoryQuery, type LineHistoryResult } from '../lib/ipc'
import { sanitizeGitText } from '../../../lib/redact'
import { GitPatchPreview } from './GitPatchPreview'
import { GitToolDialog } from './GitToolDialog'

export default function LineHistoryDialog({
  query,
  onClose,
}: {
  query: LineHistoryQuery
  onClose: () => void
}) {
  const t = useT()
  const [data, setData] = useState<LineHistoryResult>()
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let pending = true
    const id = `line-history:${crypto.randomUUID()}`
    setData(undefined)
    setError('')
    setIndex(0)
    void api
      .gitLineHistory(query, id)
      .then((result) => {
        if (pending) setData(result)
      })
      .catch((error) => {
        if (pending) setError(sanitizeGitText(errorText(error)))
      })
      .finally(() => {
        pending = false
      })
    return () => {
      if (!pending) return
      pending = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [query, attempt])
  const title = `${t('行历史')} · ${query.rel}:${query.line}`
  return (
    <GitToolDialog
      wide
      fill
      scroll={false}
      title={title}
      titleContent={<HistoryTitle path={query.rel} line={query.line} />}
      onClose={onClose}
      headerNotice={
        error ? (
          <span role="alert" className="min-w-0 flex-1 break-words text-xs text-danger">
            {error}{' '}
            <button className="text-accent" onClick={() => setAttempt((a) => a + 1)}>
              {t('common.retry')}
            </button>
          </span>
        ) : (
          !data && (
            <span role="status" className="flex-1 text-xs text-muted">
              {t('diff.loading')}
            </span>
          )
        )
      }
    >
      {data &&
        (!data.commits.length ? (
          <p className="m-auto text-muted">{t('此行没有已提交的历史')}</p>
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden rounded border border-line">
            <div className="w-1/3 shrink-0 overflow-auto border-r border-line-soft">
              {data.commits.map((commit, i) => (
                <button
                  key={commit.sha}
                  aria-pressed={i === index}
                  className="flex w-full flex-col gap-1 border-b border-line-soft px-3 py-2 text-left hover:bg-hover aria-pressed:bg-row-selected"
                  onClick={() => setIndex(i)}
                >
                  <span className="w-full truncate font-medium" title={commit.subject}>
                    {commit.subject || commit.sha.slice(0, 8)}
                  </span>
                  <span className="w-full truncate text-muted" title={commit.author}>
                    {commit.sha.slice(0, 8)} · {commit.author}
                  </span>
                  <time className="text-muted">{absoluteTime(commit.time)}</time>
                </button>
              ))}
              {data.truncated && <p className="p-2 text-warning">{t('diff.truncated')}</p>}
            </div>
            <GitPatchPreview key={index} patch={data.commits[index].patch} />
          </div>
        ))}
    </GitToolDialog>
  )
}
