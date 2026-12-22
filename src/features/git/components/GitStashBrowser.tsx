import { VirtualList } from './VirtualList'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitFile, type GitGraphDetail, type GitStashEntry } from '../lib/ipc'
import { budget } from '../lib/memoryBudget'
import { useGit } from '../store/git'
import { useUi } from '../store/ui'
import { useT } from '../i18n'
import { reportGitError } from '../lib/gitErrors'
import { absoluteTime } from '../lib/format'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { GitGraphFiles } from './GitGraphFiles'
import { GitCommitAttribution } from './GitCommitAttribution'
import { GitPatchPreview } from './GitPatchPreview'
import { Icon } from './Icon'
import { settingsButton } from './SettingsControls'
import { performStashAction, applyPreviousStash } from '../lib/gitStashActions'

import { isImagePath } from '../lib/gitImages'
import { dismissOnBackdrop } from './dialogBackdrop'
const GitCleanupDialog = lazy(() => import('./GitCleanupDialog'))
const GitImagePreview = lazy(() => import('./GitImagePreview'))
type Source = { sha: string; parent: string | null }
type StashFile = { file: GitFile; source: Source }
export function GitStashBrowser({
  root,
  initialSelection,
  onClose,
}: {
  root: string
  initialSelection?: string
  onClose: () => void
}) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy))
  const [cleanup, setCleanup] = useState(false)
  const [entries, setEntries] = useState<GitStashEntry[]>([]),
    [selected, setSelected] = useState(initialSelection ?? ''),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(false),
    [running, setRunning] = useState(false),
    [reload, setReload] = useState(0),
    [detail, setDetail] = useState<{ root: string; commit: GitGraphDetail } | null>(null),
    [files, setFiles] = useState<StashFile[]>([]),
    [file, setFile] = useState(''),
    [patch, setPatch] = useState(''),
    [skipped, setSkipped] = useState(false),
    [moreFiles, setMoreFiles] = useState(false),
    [filesLoading, setFilesLoading] = useState(false),
    [menu, setMenu] = useState<{ x: number; y: number; entry: GitStashEntry } | null>(null)
  const stashOffset = useRef(0),
    stashVersion = useRef(0),
    fileVersion = useRef(0),
    sources = useRef<Source[]>([]),
    cursor = useRef({ stage: 0, offset: 0 }),
    reads = useRef(new Set<string>()),
    locked = busy || running
  const read = async <T,>(call: (id: string) => Promise<T>) => {
    const id = `stash-preview:${crypto.randomUUID()}`
    reads.current.add(id)
    try {
      return await call(id)
    } finally {
      reads.current.delete(id)
    }
  }
  const cancel = () => {
    for (const id of reads.current) void api.gitCancelRead(id).catch(() => {})
    reads.current.clear()
  }
  const loadStashes = async (next: boolean, version: number) => {
    setLoading(true)
    try {
      const page = await api.gitStashList(root, next ? stashOffset.current : 0)
      if (stashVersion.current !== version) return
      stashOffset.current = (next ? stashOffset.current : 0) + page.entries.length
      setEntries((current) =>
        (next ? [...current, ...page.entries] : page.entries).slice(
          -budget.gitGraphPage() * budget.gitGraphPages(),
        ),
      )
      setMore(page.hasMore)
      if (!next)
        setSelected((current) => {
          if (current && page.entries.some((entry) => entry.sha === current)) return current
          if (initialSelection && page.entries.some((entry) => entry.sha === initialSelection))
            return initialSelection
          return page.entries[0]?.sha ?? ''
        })
    } catch (error) {
      if (stashVersion.current === version) reportGitError(error, root)
    } finally {
      if (stashVersion.current === version) setLoading(false)
    }
  }
  useEffect(() => {
    const version = ++stashVersion.current
    void loadStashes(false, version)
    return () => {
      stashVersion.current++
    }
  }, [root, reload])
  const loadFiles = async (version: number) => {
    setFilesLoading(true)
    try {
      const at = cursor.current,
        source = sources.current[at.stage]
      if (!source) return
      const page = await read((id) =>
        api.gitGraphFiles(root, id, source.sha, source.parent, at.offset, budget.gitGraphPage()),
      )
      if (version !== fileVersion.current) return
      cursor.current = page.hasMore
        ? { stage: at.stage, offset: at.offset + page.files.length }
        : { stage: at.stage + 1, offset: 0 }
      const next = page.files.map((file) => ({ file, source }))
      setFiles((current) =>
        [...current, ...next].slice(-budget.gitGraphPage() * budget.gitGraphPages()),
      )
      setFile((current) => current || next[0]?.file.path || '')
      setMoreFiles(page.hasMore || cursor.current.stage < sources.current.length)
      if (!page.files.length && !page.hasMore && cursor.current.stage < sources.current.length)
        await loadFiles(version)
    } catch (error) {
      if (version === fileVersion.current && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root)
    } finally {
      if (version === fileVersion.current) setFilesLoading(false)
    }
  }
  useEffect(() => {
    const version = ++fileVersion.current
    cancel()
    setDetail(null)
    setFiles([])
    setFile('')
    setPatch('')
    setSkipped(false)
    setMoreFiles(false)
    cursor.current = { stage: 0, offset: 0 }
    sources.current = []
    if (selected)
      void read((id) => api.gitGraphDetail(root, id, selected))
        .then((detail) => {
          if (version !== fileVersion.current) return
          setDetail({ root, commit: detail })
          sources.current = [
            { sha: selected, parent: detail.parents[0] ?? null },
            ...(detail.parents[2] ? [{ sha: detail.parents[2], parent: null }] : []),
          ]
          void loadFiles(version)
        })
        .catch((error) => {
          if (version === fileVersion.current && errorCode(error) !== 'git.readCancelled')
            reportGitError(error, root)
        })
    return () => {
      fileVersion.current++
      cancel()
    }
  }, [root, selected, reload])
  const chosen = files.find((item) => item.file.path === file)
  useEffect(() => {
    let alive = true
    setPatch('')
    setSkipped(false)
    if (!chosen) return
    const id = `stash-diff:${crypto.randomUUID()}`
    reads.current.add(id)
    void api
      .gitGraphDiff(root, id, chosen.source.sha, chosen.source.parent, chosen.file.path)
      .then((diff) => {
        if (alive) {
          setPatch(diff.patch)
          setSkipped(diff.truncated)
        }
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
      .finally(() => reads.current.delete(id))
    return () => {
      alive = false
      reads.current.delete(id)
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, chosen?.source.sha, chosen?.file.path])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !locked &&
        !useUi.getState().confirmReq &&
        !document.querySelector('[data-context-menu]')
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [locked, onClose])
  const action = async (entry: GitStashEntry, kind: 'apply' | 'delete') => {
    if (locked) return
    setRunning(true)
    try {
      if (!(await performStashAction(root, entry, kind))) return
      if (kind === 'apply') {
        onClose()
        return
      }
      setReload((value) => value + 1)
    } finally {
      setRunning(false)
    }
  }
  const entry = entries.find((entry) => entry.sha === selected)
  const items: MenuItem[] = menu
    ? [
        {
          label: t('git.stash.apply'),
          disabled: locked,
          onClick: () => void action(menu.entry, 'apply'),
        },
        {
          label: t('git.stash.delete'),
          disabled: locked,
          danger: true,
          onClick: () => void action(menu.entry, 'delete'),
        },
      ]
    : []
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-5"
      data-shortcut-dialog
      onMouseDown={(event) => dismissOnBackdrop(event, onClose, !locked)}
    >
      <div
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={t('git.stash.apply')}
        className="flex h-[600px] max-h-[88vh] w-[1000px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center border-b border-line px-4 py-3">
          <h2 className="flex-1 font-semibold min-w-0 truncate" title={t('git.stash.apply')}>
            {t('git.stash.apply')}
          </h2>
          <button
            className={`${settingsButton} mr-2 text-danger`}
            disabled={locked || !entries.length}
            onClick={() => setCleanup(true)}
            title={t('git.clearStash')}
          >
            {t('git.clearStash')}
          </button>
          <button
            aria-label={t('common.close')}
            title={t('common.close')}
            disabled={locked}
            onClick={onClose}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="git-dialog-preview flex min-h-0 min-w-0 flex-1">
          <div className="git-dialog-preview-sidebar flex w-[30%] min-w-0 shrink-0 flex-col border-r border-line">
            <div className="max-h-[45%] min-h-[100px] overflow-auto border-b border-line py-1">
              <VirtualList
                count={entries.length}
                rowHeight={64}
                maxHeight={200}
                selectedIndex={entries.findIndex((entry) => entry.sha === selected)}
              >
                {(index) => {
                  const entry = entries[index]
                  return (
                    <button
                      key={entry.sha}
                      role="radio"
                      aria-checked={entry.sha === selected}
                      className={`flex h-full w-full flex-col gap-1 px-3 py-2 text-left ${entry.sha === selected ? 'bg-row-selected' : 'hover:bg-hover'}`}
                      disabled={locked}
                      title={entry.message}
                      onClick={() => setSelected(entry.sha)}
                      onContextMenu={(event) => {
                        event.preventDefault()
                        setMenu({ x: event.clientX, y: event.clientY, entry })
                      }}
                    >
                      <span className="text-2xs text-muted">
                        {entry.selector} · {absoluteTime(entry.time)}
                      </span>
                      <span className="w-full truncate text-xs">{entry.message}</span>
                    </button>
                  )
                }}
              </VirtualList>
              {!entries.length ? (
                <p className="p-3 text-xs text-muted">
                  {t(loading ? 'diff.loading' : 'git.noStashes')}
                </p>
              ) : null}
              {more ? (
                <button
                  className="px-3 py-2 text-xs text-accent"
                  disabled={loading}
                  onClick={() => void loadStashes(true, stashVersion.current)}
                >
                  {t('common.loadMore')}
                </button>
              ) : null}
            </div>
            {detail?.root === root && detail.commit.sha === selected ? (
              <div className="max-h-24 shrink-0 overflow-auto border-b border-line px-3 py-2 text-xs">
                <GitCommitAttribution root={root} commit={detail.commit} />
              </div>
            ) : null}
            <GitGraphFiles
              files={files.map((item) => item.file)}
              revision={chosen?.source.sha ?? selected}
              tree={false}
              selected={file}
              onSelect={setFile}
            />
            {moreFiles ? (
              <button
                className="p-2 text-xs text-accent"
                disabled={filesLoading}
                onClick={() => void loadFiles(fileVersion.current)}
              >
                {t('common.loadMore')}
              </button>
            ) : null}
          </div>
          {chosen && isImagePath(chosen.file.path) ? (
            <Suspense fallback={null}>
              <GitImagePreview
                root={root}
                rel={chosen.file.path}
                sha={chosen.source.sha}
                parent={chosen.source.parent}
              />
            </Suspense>
          ) : (
            <GitPatchPreview patch={patch} skipped={skipped} />
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
          <button
            className={settingsButton}
            disabled={locked}
            onClick={() =>
              void applyPreviousStash(root).then(() => setReload((value) => value + 1))
            }
          >
            {t('git.stash.previous')}
          </button>
          <div className="flex min-w-0 flex-wrap justify-end gap-2">
            <button className={settingsButton} disabled={locked} onClick={onClose}>
              <span className="min-w-0 truncate" title={t('common.close')}>
                {t('common.close')}
              </span>
            </button>
            <button
              className={`${settingsButton} git-button-primary`}
              disabled={locked || !entry}
              onClick={() => {
                if (entry) void action(entry, 'apply')
              }}
            >
              <span className="min-w-0 truncate" title={t('git.stash.apply')}>
                {t('git.stash.apply')}
              </span>
            </button>
          </div>
        </div>
      </div>
      {cleanup ? (
        <Suspense fallback={null}>
          <GitCleanupDialog
            root={root}
            kind="stashes"
            onClose={() => setCleanup(false)}
            onChanged={() => setReload((value) => value + 1)}
          />
        </Suspense>
      ) : null}
      {menu ? <ContextMenu {...menu} items={items} onClose={() => setMenu(null)} /> : null}
    </div>
  )
}
