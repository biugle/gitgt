import { usePreviewSyntax } from './usePreviewSyntax'
import { useEffect, useRef, useState } from 'react'
import {
  api,
  errorCode,
  type GitFileHistoryEntry,
  type GitGraphDetail,
  type PreviewFormat,
} from '../lib/ipc'
import { reportGitError } from '../lib/gitErrors'
import { useT } from '../i18n'
import { GitToolDialog } from './GitToolDialog'
import { VirtualList } from './VirtualList'
import { GitRevisionPreview } from './GitRevisionPreview'
import { isImagePath } from '../lib/gitImages'
import { GitDiffPicker, useDiffLayout, type DiffView } from './GitDiffPicker'
import { useGitWhitespace } from './useGitWhitespace'
import { GitPreviewHeading, HistoryTitle } from './GitFilePreviewTitle'
import { GitCommitAttribution } from './GitCommitAttribution'
import { settingsButton } from './SettingsControls'
import { ContextMenu } from './ContextMenu'
import { gitFileMenu } from '../lib/gitFileMenu'
import { useEditorMenu } from '../lib/worktreeEditor'
import { useGitFilePresence } from '../lib/useGitFilePresence'
import { absoluteTime } from '../lib/format'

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
  const [detail, setDetail] = useState<{ root: string; commit: GitGraphDetail } | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; entry: GitFileHistoryEntry } | null>(
    null,
  )
  const exists = useGitFilePresence(root, menu?.entry.path ?? null)
  const editor = useEditorMenu(root, menu?.entry.path, 'history')
  const [format, setFormat] = useState<PreviewFormat>()
  const [mode, setMode] = useState<DiffView>('unified')
  const diffLayout = useDiffLayout(mode)
  const syntax = usePreviewSyntax(
    selected && !isImagePath(selected.path) ? selected.path : undefined,
    root,
    selected?.sha,
    mode,
  )
  const whitespace = useGitWhitespace(!!selected && !isImagePath(selected.path) && mode !== 'blame')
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
    setDetail(null)
    if (!selected) return
    let alive = true
    const detailId = `file-history-detail:${crypto.randomUUID()}`
    void api
      .gitGraphDetail(root, detailId, selected.sha)
      .then((commit) => {
        if (alive) setDetail({ root, commit })
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
    return () => {
      alive = false
      void api.gitCancelRead(detailId).catch(() => {})
    }
  }, [root, selected])
  return (
    <GitToolDialog
      title={t('文件历史')}
      titleContent={<HistoryTitle path={rel} />}
      wide
      fill
      scroll={false}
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
      <div className="shrink-0 min-w-0 overflow-hidden" style={{ height: 'min(216px, 25vh)' }}>
        <VirtualList
          fill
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
                onContextMenu={(event) => {
                  event.preventDefault()
                  setMenu({ x: event.clientX, y: event.clientY, entry })
                }}
              >
                <span className="shrink-0 font-mono text-muted">{entry.sha.slice(0, 7)}</span>
                <span className="min-w-0 flex-1 truncate" title={entry.subject}>
                  {entry.subject}
                </span>
                <span className="w-[15%] shrink-0 truncate text-muted" title={entry.author}>
                  {entry.author}
                </span>
                <span
                  className="w-[26ch] shrink-0 truncate text-muted"
                  title={absoluteTime(entry.time)}
                >
                  {absoluteTime(entry.time)}
                </span>
              </button>
            )
          }}
        </VirtualList>
      </div>
      {selected ? (
        <div
          className="flex h-7 min-h-7 shrink-0 items-center gap-2 select-text text-muted"
          title={
            selected.previousPath ? `${selected.previousPath} → ${selected.path}` : selected.path
          }
        >
          <GitPreviewHeading
            file={selected}
            previousPath={selected.previousPath}
            format={format}
            syntax={syntax.control}
          />
          {whitespace.control}
          {!isImagePath(selected.path) && (
            <GitDiffPicker direction={diffLayout.direction} value={mode} onPick={setMode} />
          )}
        </div>
      ) : null}
      {detail?.root === root && detail.commit.sha === selected?.sha ? (
        <div className="max-h-24 shrink-0 overflow-auto px-2 py-1 text-xs">
          <GitCommitAttribution root={root} commit={detail.commit} />
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 overflow-hidden rounded border border-line">
        {selected ? (
          <GitRevisionPreview
            onFormat={setFormat}
            layout={diffLayout.patch}
            highlightPath={syntax.path}
            mode={mode}
            whitespace={whitespace}
            root={root}
            deleted={selected.status === 'D'}
            onNavigate={onClose}
            rel={selected.path}
            sha={selected.sha}
            parent={selected.parents[0] ?? null}
          />
        ) : (
          <span className="m-auto text-muted">
            {t(loading ? 'diff.loading' : 'git.graph.empty')}
          </span>
        )}
      </div>
      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={gitFileMenu(root, menu.entry.path, menu.entry.sha, false, exists, editor)}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </GitToolDialog>
  )
}
