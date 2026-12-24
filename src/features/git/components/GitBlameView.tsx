import { createLayoutObserver } from '../../../shared/layout-observer'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, errorCode, errorText, type GitFileBlame } from '../lib/ipc'
import { budget, lightMemory } from '../lib/memoryBudget'
import { useT } from '../i18n'
import { useTabs } from '../store/tabs'
import { useSettings } from '../store/settings'
import { jumpToGitCommit } from '../lib/gitGraphState'
import { absoluteTime } from '../lib/format'
import { logGitError } from '../lib/gitErrors'
import { changedPatchLines } from '../lib/gitLineSelection'

function blameRangeAt(ranges: GitFileBlame['ranges'], line: number) {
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
  root,
  rel,
  sha = null,
  staged = false,
  patch,
  changedSide = 'new',
  epoch,
}: {
  root: string
  rel: string
  sha?: string | null
  staged?: boolean
  patch?: string
  changedSide?: 'old' | 'new'
  epoch?: number
}) {
  const t = useT()
  const fontSize = useSettings((s) => s.fontSize),
    rowHeight = Math.max(24, Math.ceil(fontSize * 1.6))
  const [data, setData] = useState<GitFileBlame | null>(null),
    [error, setError] = useState('')
  const [viewport, setViewport] = useState({ top: 0, height: 400 })
  const ref = useRef<HTMLDivElement>(null)
  const located = useRef(false)
  const changed = useMemo(
    () =>
      patch === undefined
        ? undefined
        : changedPatchLines(patch, changedSide, data?.lines.length ?? 0),
    [patch, changedSide, data],
  )
  useEffect(() => {
    const id = `blame:${crypto.randomUUID()}`
    let alive = true
    located.current = false
    setViewport((current) => ({ ...current, top: 0 }))
    setData(null)
    setError('')
    void api
      .gitGraphBlame(root, id, sha, rel, lightMemory(), staged)
      .then((data) => {
        if (alive) setData(data)
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') {
          logGitError(error, root, t('diff.blame'))
          setError(errorText(error))
        }
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, rel, sha, staged, epoch])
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
    if (!node || !data || located.current || !changed?.size) return
    located.current = true
    if (node.scrollTop > 0) return
    node.scrollTop = Math.max(0, Math.min(...changed) - 4) * rowHeight
    setViewport((current) => ({ ...current, top: node.scrollTop }))
  }, [changed, data, rowHeight])
  if (error) return <div className="p-4 text-xs text-danger">{error}</div>
  if (!data) return <div className="p-4 text-xs text-muted">{t('diff.loading')}</div>
  const start = Math.max(0, Math.floor(viewport.top / rowHeight) - 10),
    end = Math.min(data.lines.length, Math.ceil((viewport.top + viewport.height) / rowHeight) + 10)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {data.truncated ? <p className="px-3 text-xs text-warning">{t('diff.truncated')}</p> : null}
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
                    onClick={() => {
                      if (range) jumpToGitCommit(root, range.uncommitted ? '*' : range.sha)
                      useTabs.getState().openGitGraph(root)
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
                    {text}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
