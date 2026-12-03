import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitFileHistoryEntry } from '../lib/ipc'
import { reportGitError } from '../lib/gitErrors'
import { useT } from '../i18n'
import { GitToolDialog } from './GitToolDialog'
import { VirtualList } from './VirtualList'
import { GitPatchPreview } from './GitPatchPreview'
import { settingsButton } from './SettingsControls'
const ImagePreview = lazy(() => import('./GitImagePreview'))

export default function GitFileHistoryDialog({
  root,
  rel,
  revision,
  onClose,
}: {
  root: string
  rel: string
  revision: string | null
  onClose: () => void
}) {
  const t = useT(),
    request = useRef(''),
    anchor = useRef(revision),
    offset = useRef(0)
  const [entries, setEntries] = useState<GitFileHistoryEntry[]>([]),
    [selected, setSelected] = useState<GitFileHistoryEntry | null>(null),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(false)
  const [diff, setDiff] = useState<{ patch: string; binary: boolean; truncated: boolean } | null>(
    null,
  )
  const load = async (next: boolean) => {
    if (request.current) return
    const id = `file-history:${crypto.randomUUID()}`
    request.current = id
    setLoading(true)
    try {
      const page = await api.gitFileHistory(
        root,
        rel,
        anchor.current,
        next ? offset.current : 0,
        id,
      )
      if (request.current !== id) return
      anchor.current = page.anchor
      offset.current = (next ? offset.current : 0) + page.entries.length
      setEntries((current) => (next ? [...current, ...page.entries] : page.entries).slice(-300))
      setMore(page.hasMore)
      if (!next) setSelected(page.entries[0] ?? null)
    } catch (error) {
      if (request.current === id && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root)
    } finally {
      if (request.current === id) {
        request.current = ''
        setLoading(false)
      }
    }
  }
  useEffect(() => {
    void load(false)
    return () => {
      if (request.current) void api.gitCancelRead(request.current).catch(() => {})
      request.current = ''
    }
  }, [root, rel, revision])
  useEffect(() => {
    setDiff(null)
    if (!selected) return
    let alive = true
    const id = `file-diff:${crypto.randomUUID()}`
    void api
      .gitGraphDiff(root, id, selected.sha, selected.parents[0] ?? null, selected.path)
      .then((value) => {
        if (alive) setDiff(value)
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, selected])
  return (
    <GitToolDialog
      title={t('文件历史')}
      wide
      onClose={onClose}
      footer={
        more ? (
          <button disabled={loading} className={settingsButton} onClick={() => void load(true)}>
            <span className="min-w-0 truncate" title={t('common.loadMore')}>
              {t('common.loadMore')}
            </span>
          </button>
        ) : null
      }
    >
      <div className="select-text truncate" title={rel}>
        {rel}
      </div>
      <VirtualList
        count={entries.length}
        rowHeight={36}
        maxHeight={216}
        label={t('文件历史')}
        selectedIndex={entries.findIndex((entry) => entry.sha === selected?.sha)}
      >
        {(index) => {
          const entry = entries[index]
          return (
            <button
              className={`flex h-9 w-full items-center gap-3 rounded px-2 text-left ${selected?.sha === entry.sha ? 'bg-row-selected' : 'hover:bg-hover'}`}
              onClick={() => setSelected(entry)}
            >
              <span className="shrink-0 font-mono text-muted">{entry.sha.slice(0, 7)}</span>
              <span className="min-w-0 flex-1 truncate" title={entry.subject}>
                {entry.subject}
              </span>
              <span className="max-w-[25%] truncate text-muted" title={entry.author}>
                {entry.author}
              </span>
            </button>
          )
        }}
      </VirtualList>
      {selected ? (
        <div
          className="select-text truncate text-muted"
          title={
            selected.previousPath ? `${selected.previousPath} → ${selected.path}` : selected.path
          }
        >
          {selected.previousPath ? `${selected.previousPath} → ` : ''}
          {selected.path}
        </div>
      ) : null}
      <div className="flex min-h-[220px] flex-1 overflow-hidden rounded border border-line">
        {selected && /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(selected.path) ? (
          <Suspense fallback={null}>
            <ImagePreview
              root={root}
              rel={selected.path}
              sha={selected.sha}
              parent={selected.parents[0] ?? null}
            />
          </Suspense>
        ) : diff ? (
          <GitPatchPreview patch={diff.patch} skipped={diff.binary || diff.truncated} />
        ) : (
          <span className="m-auto text-muted">
            {t(loading || selected ? 'diff.loading' : 'git.graph.empty')}
          </span>
        )}
      </div>
    </GitToolDialog>
  )
}
