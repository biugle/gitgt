import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  api,
  errorCode,
  type GitConflictPreview as Preview,
  type GitConflictSelection,
} from '../lib/ipc'
import { reportGitError } from '../lib/gitErrors'
import { copyText } from '../lib/clipboard'
import { useT } from '../i18n'
import { ContextMenu } from './ContextMenu'
import { conflictContext, conflictDiff } from '../lib/conflictDiff'
import { settingsButton } from './SettingsControls'
export default function GitConflictPreview({
  root,
  rel,
  epoch,
  patch,
  initialScrollTop = 0,
  onScrollPosition,
  locked,
  currentTitle,
  incomingTitle,
  currentLabel,
  incomingLabel,
  onResolve,
}: {
  root: string
  rel: string
  epoch: number
  initialScrollTop?: number
  onScrollPosition?: (top: number) => void
  patch: string
  currentTitle: string
  incomingTitle: string
  locked: boolean
  currentLabel: string
  incomingLabel: string
  onResolve: (strategy: 'ours' | 'theirs' | 'both', region: GitConflictSelection) => Promise<void>
}) {
  const [menu, setMenu] = useState<{ x: number; y: number; text: string } | null>(null)
  const t = useT(),
    [data, setData] = useState<Preview | null>(null),
    [running, setRunning] = useState(false),
    [refreshing, setRefreshing] = useState(true)
  const rootNode = useRef<HTMLDivElement>(null),
    scrollPosition = useRef(initialScrollTop),
    pendingScroll = useRef<{
      top: number
      anchor?: { ours: string; theirs: string; offset: number }
    } | null>(null)
  useLayoutEffect(() => {
    const node = rootNode.current
    if (!node || !data) return
    const pending = pendingScroll.current
    let top = pending?.top ?? scrollPosition.current
    if (pending?.anchor) {
      const index = data.blocks.findIndex(
        (block) => block.ours === pending.anchor?.ours && block.theirs === pending.anchor?.theirs,
      )
      const anchor = node.querySelector<HTMLElement>(`[data-conflict-block="${index}"]`)
      if (anchor)
        top =
          node.scrollTop +
          anchor.getBoundingClientRect().top -
          node.getBoundingClientRect().top -
          pending.anchor.offset
    }
    node.scrollTop = Math.max(0, top)
    scrollPosition.current = node.scrollTop
    onScrollPosition?.(node.scrollTop)
    pendingScroll.current = null
  }, [data])
  const selectionText = () => {
    const selection = window.getSelection()
    if (
      !selection ||
      selection.isCollapsed ||
      !selection.rangeCount ||
      !rootNode.current?.contains(selection.anchorNode) ||
      !rootNode.current?.contains(selection.focusNode)
    )
      return ''
    const fragment = selection.getRangeAt(0).cloneContents()
    fragment.querySelectorAll('[data-conflict-ui]').forEach((node) => node.remove())
    const pieces = [...fragment.querySelectorAll('pre')].map((node) => node.textContent ?? '')
    return pieces.length ? pieces.join('') : (fragment.textContent ?? '')
  }
  const diff = useMemo(() => conflictDiff(patch), [patch])
  useEffect(() => {
    let alive = true
    const id = `conflict-preview:${crypto.randomUUID()}`
    setRefreshing(true)
    setMenu(null)
    void api
      .gitConflictPreview(root, rel, id)
      .then((value) => {
        if (alive) setData(value)
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
      .finally(() => {
        if (alive) setRefreshing(false)
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, rel, epoch])
  const resolve = async (strategy: 'ours' | 'theirs' | 'both', id: string) => {
    if (!data || locked || running || refreshing) return
    const node = rootNode.current
    const index = data.blocks.findIndex((block) => block.id === id)
    const next = data.blocks[index + 1]
    const nextNode = node?.querySelector<HTMLElement>(`[data-conflict-block="${index + 1}"]`)
    if (node)
      pendingScroll.current = {
        top: node.scrollTop,
        anchor:
          next && nextNode
            ? {
                ours: next.ours,
                theirs: next.theirs,
                offset: nextNode.getBoundingClientRect().top - node.getBoundingClientRect().top,
              }
            : undefined,
      }
    setRunning(true)
    try {
      await onResolve(strategy, { id, fingerprint: data.fingerprint })
    } finally {
      setRunning(false)
    }
  }
  const text = (value: string, tone = '') =>
    value ? (
      <pre className={`m-0 min-w-0 whitespace-pre overflow-x-auto px-3 py-2 ${tone}`}>{value}</pre>
    ) : null
  const context = (value: string, firstLine: number, includeEnd = false) =>
    conflictContext(value, firstLine, diff, includeEnd).map((group, index) => (
      <div key={index} data-conflict-context={group.kind}>
        {text(
          group.text,
          group.kind === 'added'
            ? 'bg-success/10 text-success'
            : group.kind === 'removed'
              ? 'bg-danger/10 text-danger'
              : '',
        )}
      </div>
    ))
  const side = (value: string, title: string, side: 'current' | 'incoming') => (
    <div className={`conflict-side conflict-side-${side}`} data-conflict-side={side}>
      <div
        data-conflict-ui
        className="conflict-source-label select-none"
        style={{ fontFamily: 'var(--font-sans)' }}
      >
        {title}
      </div>
      {value ? (
        text(value)
      ) : (
        <p data-conflict-ui className="select-none px-3 py-2 text-xs text-muted">
          {t('git.conflictEmpty')}
        </p>
      )}
    </div>
  )
  return (
    <div
      ref={rootNode}
      onScroll={(event) => {
        scrollPosition.current = event.currentTarget.scrollTop
        onScrollPosition?.(scrollPosition.current)
      }}
      onCopy={(event) => {
        const selected = selectionText()
        if (!selected) return
        event.preventDefault()
        event.clipboardData.setData('text/plain', selected)
      }}
      className="diff-selectable min-h-0 min-w-0 flex-1 overflow-auto font-mono"
      style={{ fontSize: 'var(--code-fs)', overflowAnchor: 'none' }}
      onContextMenu={(event) => {
        const selected = selectionText()
        if (!selected) return
        event.preventDefault()
        event.stopPropagation()
        setMenu({ x: event.clientX, y: event.clientY, text: selected })
      }}
    >
      {!data ? (
        <p className="p-4 text-xs text-muted">{t('diff.loading')}</p>
      ) : data.truncated ? (
        <p className="p-4 text-xs text-muted">{t('diff.previewSkipped')}</p>
      ) : (
        <>
          {data.blocks.map((block, index) => (
            <section key={block.id} data-conflict-block={index}>
              {context(block.before, index === 0 ? 1 : data.blocks[index - 1].endLine + 1)}
              {context('', block.startLine, true)}
              <div
                data-conflict-ui
                className="select-none flex flex-wrap items-center gap-2 border-y border-line-soft bg-panel px-3 py-2 text-xs"
                style={{ fontFamily: 'var(--font-sans)' }}
              >
                <button
                  className={settingsButton}
                  disabled={locked || running || refreshing}
                  onClick={() => void resolve('ours', block.id)}
                >
                  {currentLabel}
                </button>
                <button
                  className={settingsButton}
                  disabled={locked || running || refreshing}
                  onClick={() => void resolve('theirs', block.id)}
                >
                  {incomingLabel}
                </button>
                <button
                  className={settingsButton}
                  disabled={locked || running || refreshing}
                  onClick={() => void resolve('both', block.id)}
                >
                  {t('git.resolveBoth')}
                </button>
              </div>
              {side(block.ours, currentTitle, 'current')}
              {side(block.theirs, incomingTitle, 'incoming')}
            </section>
          ))}
          {context(
            data.trailing,
            data.blocks.length ? data.blocks[data.blocks.length - 1].endLine + 1 : 1,
            true,
          )}
        </>
      )}
      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={[{ label: t('diff.copy'), onClick: () => void copyText(menu.text) }]}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  )
}
