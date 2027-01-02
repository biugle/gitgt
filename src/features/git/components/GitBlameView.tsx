import { previewMenuItems, type PreviewMenuActions } from '../lib/previewMenu'
import { ContextMenu } from './ContextMenu'
import { createLayoutObserver } from '../../../shared/layout-observer'
import { sanitizeGitText } from '../../../lib/redact'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, errorCode, errorText, type GitFileBlame } from '../lib/ipc'
import { budget, lightMemory } from '../lib/memoryBudget'
import { useT } from '../i18n'
import { useTabs } from '../store/tabs'
import { useSettings } from '../store/settings'
import { jumpToGitCommit } from '../lib/gitGraphState'
import { absoluteTime } from '../lib/format'
import { logGitError } from '../lib/gitErrors'
import { useBlameHighlight } from './usePatchHighlight'
import { changedPatchLines } from '../lib/gitLineSelection'

type DisplayBlame = Pick<GitFileBlame, 'lines' | 'truncated'> & {
  ranges: Pick<
    GitFileBlame['ranges'][number],
    | 'startLine'
    | 'lineCount'
    | 'author'
    | 'sha'
    | 'authorTime'
    | 'authorEmail'
    | 'summary'
    | 'uncommitted'
  >[]
}

function blameRangeAt(ranges: DisplayBlame['ranges'], line: number) {
  let low = 0,
    high = ranges.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (ranges[mid].startLine <= line) low = mid + 1
    else high = mid
  }
  const range = ranges[low - 1]
  return range && line < range.startLine + range.lineCount ? range : undefined
}

export function GitBlameView({
  highlight,
  root,
  rel,
  sha = null,
  staged = false,
  patch,
  changedSide = 'new',
  epoch,
  disabled = false,
  onNavigate,
  onLineHistory,
  onFileHistory,
  aiExplain,
  patchTruncated = false,
}: PreviewMenuActions & {
  highlight?: boolean
  root: string
  rel: string
  sha?: string | null
  staged?: boolean
  patch?: string
  changedSide?: 'old' | 'new'
  epoch?: number
  disabled?: boolean
  onNavigate?: () => void
  patchTruncated?: boolean
}) {
  const t = useT()
  const [data, setData] = useState<GitFileBlame | null>(null),
    [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const id = `blame:${crypto.randomUUID()}`
    let pending = true
    setData(null)
    setError('')
    void api
      .gitGraphBlame(root, id, sha, rel, lightMemory(), staged)
      .then((data) => {
        if (pending) setData(data)
        pending = false
      })
      .catch((error) => {
        if (!pending) return
        pending = false
        if (errorCode(error) !== 'git.readCancelled') logGitError(error, root, t('diff.blame'))
        setError(sanitizeGitText(errorText(error)) || t('error.git.readFailed'))
      })
    return () => {
      if (!pending) return
      pending = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, rel, sha, staged, epoch, attempt])
  if (error)
    return (
      <div role="alert" className="overflow-auto break-words p-4 text-xs text-danger">
        {error}
        <button
          type="button"
          className="ml-2 text-accent hover:underline"
          onClick={() => setAttempt((value) => value + 1)}
        >
          {t('common.retry')}
        </button>
      </div>
    )
  if (!data)
    return (
      <div role="status" className="git-motion-pending p-4 text-xs text-muted">
        {t('diff.loading')}
      </div>
    )
  return (
    <GitBlameLines
      key={[root, rel, sha, staged, epoch].join('\0')}
      onLineHistory={onLineHistory}
      onFileHistory={onFileHistory}
      aiExplain={aiExplain}
      path={highlight ? rel : undefined}
      data={data}
      patch={patch}
      changedSide={changedSide}
      disabled={disabled}
      patchTruncated={patchTruncated}
      onJump={(target) => {
        jumpToGitCommit(root, target)
        useTabs.getState().openGitGraph(root)
        onNavigate?.()
      }}
    />
  )
}

export function GitBlameLines({
  path,
  data,
  patch,
  changedSide = 'new',
  disabled,
  patchTruncated,
  onJump,
  onLineHistory,
  onFileHistory,
  aiExplain,
}: PreviewMenuActions & {
  path?: string
  data: DisplayBlame
  patch?: string
  changedSide?: 'old' | 'new'
  patchTruncated?: boolean
  disabled?: boolean
  onJump: (target: string) => void
}) {
  const t = useT()
  const [menu, setMenu] = useState<{ x: number; y: number; line: number; text: string }>()
  const highlight = useBlameHighlight(data.lines, path)
  const fontSize = useSettings((s) => s.fontSize),
    rowHeight = Math.max(24, Math.ceil(fontSize * 1.6))
  const [viewport, setViewport] = useState({ top: 0, height: 400 })
  const ref = useRef<HTMLDivElement>(null)
  const located = useRef(false)
  const changed = useMemo(
    () =>
      patch === undefined ? undefined : changedPatchLines(patch, changedSide, data.lines.length),
    [patch, changedSide, data],
  )
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = createLayoutObserver(() =>
      setViewport((current) =>
        current.height === node.clientHeight ? current : { ...current, height: node.clientHeight },
      ),
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [data])
  useEffect(() => {
    const node = ref.current
    if (!node || located.current || !changed?.size) return
    located.current = true
    if (node.scrollTop > 0) return
    node.scrollTop = Math.max(0, Math.min(...changed) - 4) * rowHeight
    setViewport((current) => ({ ...current, top: node.scrollTop }))
  }, [changed, data, rowHeight])
  if (!data.lines.length)
    return (
      <p role="status" className="p-4 text-xs text-muted">
        {t('git.conflictEmpty')}
      </p>
    )
  const start = Math.max(0, Math.floor(viewport.top / rowHeight) - 10),
    end = Math.min(data.lines.length, Math.ceil((viewport.top + viewport.height) / rowHeight) + 10)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {data.truncated || patchTruncated ? (
        <p className="px-3 text-xs text-warning">{t('diff.truncated')}</p>
      ) : null}
      <div
        ref={ref}
        className="min-h-0 flex-1 overflow-auto text-xs"
        onScroll={(event) => {
          const top = event.currentTarget.scrollTop
          setViewport((current) => ({ ...current, top }))
        }}
      >
        <div
          className="relative w-max min-w-full"
          style={{ height: data.lines.length * rowHeight }}
        >
          <div className="absolute inset-x-0" style={{ top: start * rowHeight }}>
            {data.lines.slice(start, end).map((text, local) => {
              const index = start + local,
                range = blameRangeAt(data.ranges, index + 1)
              const highlighted = changed?.has(index + 1) ?? Boolean(range?.uncommitted)
              const time = range && !range.uncommitted ? absoluteTime(range.authorTime) : ''
              const tooltip = range
                ? range.uncommitted
                  ? t('git.graph.working')
                  : [
                      time,
                      range.sha,
                      `${range.author}${range.authorEmail ? ` <${range.authorEmail}>` : ''}`,
                      range.summary,
                    ]
                      .filter(Boolean)
                      .join('\n')
                : undefined
              return (
                <div
                  key={index}
                  onContextMenu={
                    onLineHistory || onFileHistory || aiExplain
                      ? (event) => {
                          event.preventDefault()
                          event.stopPropagation()
                          setMenu({ x: event.clientX, y: event.clientY, line: index + 1, text })
                        }
                      : undefined
                  }
                  className={`flex items-center ${highlighted ? 'git-blame-changed' : 'hover:bg-hover'}`}
                  data-blame-changed={highlighted || undefined}
                  style={{ height: rowHeight }}
                >
                  <button
                    className={`flex min-w-0 shrink-0 items-center gap-2 border-r border-line px-2 text-left hover:text-accent ${highlighted ? 'text-accent' : 'text-muted'}`}
                    style={{ width: budget.gitBlameMetaWidth() }}
                    data-tip={tooltip}
                    data-tip-leading={time || undefined}
                    title={tooltip}
                    disabled={!range || disabled}
                    onClick={() => {
                      if (!range || disabled) return
                      onJump(range.uncommitted ? '*' : range.sha)
                    }}
                  >
                    <span className="shrink-0 font-mono">
                      {range?.uncommitted ? '*' : range?.sha.slice(0, 8)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {range?.uncommitted ? t('git.graph.working') : range?.author}
                    </span>
                  </button>
                  <span className="w-12 shrink-0 pr-2 text-right text-muted/60">{index + 1}</span>
                  <span
                    className={`diff-selectable whitespace-pre pr-4 font-mono ${highlighted ? 'text-accent' : ''}`}
                    style={{ fontSize }}
                  >
                    {highlight(index, 'new', text)}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {menu && (
        <ContextMenu
          {...menu}
          onClose={() => setMenu(undefined)}
          items={previewMenuItems(
            { onLineHistory, onFileHistory, aiExplain },
            changedSide,
            menu.line,
            menu.text,
            menu.text,
          )}
        />
      )}
    </div>
  )
}
