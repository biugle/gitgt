import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { useLocale, useT } from '../i18n'
import type { MessageKey } from '../i18n/types'
import { api, type GitCommandHistoryEntry } from '../lib/ipc'
import gitLimits from '../lib/gitUiLimits.json'
import { formatTimestamp } from '../../../shared/date-format'
import { Icon } from './Icon'
import { dismissOnBackdrop } from './dialogBackdrop'

type HistoryChanged = { root: string; record: GitCommandHistoryEntry }

export function insertRecord(
  current: GitCommandHistoryEntry[],
  incoming: GitCommandHistoryEntry,
): GitCommandHistoryEntry[] {
  const next = current.filter((record) => record.id !== incoming.id)
  next.push(incoming)
  next.sort((left, right) => left.startedAt - right.startedAt)
  return next.slice(-gitLimits.commandHistory.maxEntries)
}

function mergeHistory(
  snapshot: GitCommandHistoryEntry[],
  live: GitCommandHistoryEntry[],
): GitCommandHistoryEntry[] {
  const merged = new Map(snapshot.map((record) => [record.id, record]))
  for (const record of live) merged.set(record.id, record)
  return [...merged.values()]
    .sort((left, right) => left.startedAt - right.startedAt)
    .slice(-gitLimits.commandHistory.maxEntries)
}

function statusKey(status: GitCommandHistoryEntry['status']): MessageKey {
  switch (status) {
    case 'running':
      return 'git.commandHistory.running'
    case 'success':
      return 'git.commandHistory.success'
    case 'cancelled':
      return 'git.commandHistory.cancelled'
    case 'interrupted':
      return 'git.commandHistory.interrupted'
    default:
      return 'git.commandHistory.failure'
  }
}

function splitCommand(command: string): string[] {
  const tokens: string[] = []
  let token = ''
  let quote = ''
  let escaped = false
  for (const character of command) {
    if (escaped) {
      token += character
      escaped = false
    } else if (character === '\\' && quote !== "'") {
      escaped = true
    } else if (quote) {
      if (character === quote) quote = ''
      else token += character
    } else if (character === '"' || character === "'") {
      quote = character
    } else if (/\s/.test(character)) {
      if (token) tokens.push(token)
      token = ''
    } else {
      token += character
    }
  }
  if (escaped) token += '\\'
  if (token) tokens.push(token)
  return tokens
}

function operationForCommand(command: string): string | null {
  const tokens = splitCommand(command)
  const program = tokens.shift()?.split(/[\\/]/).at(-1)?.toLowerCase()
  if (program !== 'git' && program !== 'git.exe') return null
  const args: string[] = []
  while (tokens.length) {
    const arg = tokens.shift()!
    if (
      [
        '-c',
        '-C',
        '--git-dir',
        '--work-tree',
        '--namespace',
        '--super-prefix',
        '--exec-path',
        '--config-env',
      ].includes(arg)
    ) {
      tokens.shift()
      continue
    }
    if (
      /^-[cC].+/.test(arg) ||
      /^--(?:git-dir|work-tree|namespace|super-prefix|exec-path|config-env)=/.test(arg) ||
      [
        '--no-optional-locks',
        '--no-pager',
        '--paginate',
        '--no-replace-objects',
        '--bare',
        '--literal-pathspecs',
        '--glob-pathspecs',
        '--noglob-pathspecs',
        '--icase-pathspecs',
      ].includes(arg)
    )
      continue
    if (arg.startsWith('-')) continue
    args.unshift(arg)
    args.push(...tokens)
    break
  }
  const [subcommand, ...rest] = args
  if (!subcommand) return null
  const readOnly = (flags: string[]) => rest.some((arg) => flags.includes(arg))
  switch (subcommand) {
    case 'branch':
      return readOnly([
        '-a',
        '--all',
        '-r',
        '--remotes',
        '-l',
        '--list',
        '--show-current',
        '--contains',
        '--no-contains',
        '--merged',
        '--no-merged',
        '--points-at',
        '--format',
        '--sort',
      ]) || rest.length === 0
        ? null
        : 'branch'
    case 'tag':
      return readOnly([
        '-l',
        '--list',
        '--contains',
        '--no-contains',
        '--merged',
        '--no-merged',
        '--points-at',
        '--format',
        '--sort',
      ]) || rest.length === 0
        ? null
        : 'tag'
    case 'stash': {
      if (readOnly(['--help', '-h', 'list', 'show'])) return null
      const action = rest.find((arg) => !arg.startsWith('-'))
      return !action || ['push', 'save', 'apply', 'pop', 'drop', 'clear', 'store'].includes(action)
        ? 'stash'
        : null
    }
    case 'remote':
      return ['add', 'remove', 'rm', 'rename', 'set-url', 'set-head', 'prune', 'update'].includes(
        rest[0] ?? '',
      )
        ? 'remote'
        : null
    case 'config':
      if (
        rest.some((arg) =>
          [
            '--add',
            '--unset',
            '--unset-all',
            '--replace-all',
            '--remove-section',
            '--rename-section',
            '--edit',
          ].includes(arg),
        )
      )
        return 'config'
      if (
        readOnly([
          '--get',
          '--get-all',
          '--get-regexp',
          '--get-urlmatch',
          '--list',
          '-l',
          '--name-only',
          '--show-origin',
          '--show-scope',
        ])
      )
        return null
      return rest.filter((arg) => !arg.startsWith('-')).length >= 2 ? 'config' : null
    case 'worktree':
      return ['add', 'remove', 'move', 'prune', 'lock', 'unlock', 'repair'].includes(rest[0] ?? '')
        ? 'worktree'
        : null
    case 'submodule':
      return [
        'add',
        'deinit',
        'update',
        'sync',
        'move',
        'set-branch',
        'set-url',
        'absorbgitdirs',
      ].includes(rest[0] ?? '')
        ? 'submodule'
        : null
    case 'lfs':
      return [
        'install',
        'uninstall',
        'track',
        'untrack',
        'pull',
        'fetch',
        'push',
        'checkout',
        'prune',
        'migrate',
        'locks',
        'unlock',
      ].includes(rest[0] ?? '')
        ? 'lfs'
        : null
    case 'update-index':
      return 'stage'
    case 'fetch':
    case 'pull':
    case 'push':
    case 'clone':
    case 'init':
    case 'commit':
    case 'add':
    case 'rm':
    case 'mv':
    case 'clean':
    case 'checkout':
    case 'switch':
    case 'merge':
    case 'rebase':
    case 'cherry-pick':
    case 'revert':
    case 'reset':
    case 'restore':
    case 'am':
      return subcommand
    default:
      return null
  }
}

export function historyOperation(record: GitCommandHistoryEntry): string | null {
  return record.operationType || operationForCommand(record.command)
}

export function GitCommandHistoryDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT()
  const locale = useLocale()
  const [records, setRecords] = useState<GitCommandHistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const keepAtBottom = useRef(true)
  const revision = useRef(0)
  const title = t('git.commandHistory.title')
  const projectName = root.split(/[\\/]/).filter(Boolean).at(-1) ?? root
  const visibleRecords = records.flatMap((record) => {
    const operationType = historyOperation(record)
    return operationType ? [{ record, operationType }] : []
  })

  const load = async () => {
    const snapshotRevision = revision.current
    setLoading(true)
    setLoadFailed(false)
    try {
      const next = await api.gitCommandHistory(root)
      setRecords((current) =>
        revision.current === snapshotRevision ? next : mergeHistory(next, current),
      )
      keepAtBottom.current = true
    } catch {
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let alive = true
    let unlisten: UnlistenFn | undefined
    void (async () => {
      try {
        const stop = await listen<HistoryChanged>('git-command-history:changed', (event) => {
          if (!alive || event.payload.root !== root) return
          revision.current++
          setRecords((current) => insertRecord(current, event.payload.record))
        })
        if (alive) unlisten = stop
        else stop()
      } catch {
        // The snapshot below remains available if event delivery is unavailable.
      }
      const snapshotRevision = revision.current
      try {
        const next = await api.gitCommandHistory(root)
        if (alive) {
          setRecords((current) =>
            revision.current === snapshotRevision ? next : mergeHistory(next, current),
          )
          keepAtBottom.current = true
        }
      } catch {
        if (alive) setLoadFailed(true)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
      unlisten?.()
    }
  }, [root])

  useLayoutEffect(() => {
    const node = scroll.current
    if (node && keepAtBottom.current) node.scrollTop = node.scrollHeight
  }, [records, loading])

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
      data-shortcut-dialog
      onMouseDown={(event) => dismissOnBackdrop(event, onClose)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <section
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={title}
        className="flex h-[min(78vh,780px)] max-h-[calc(100vh-32px)] w-[1040px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
          <Icon name="terminal-panel" size={17} className="shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold" title={title}>
              {title}
            </h2>
            <p className="truncate text-2xs text-muted" title={root}>
              {projectName} · {root}
            </p>
          </div>
          <span className="shrink-0 text-2xs tabular-nums text-muted">
            {visibleRecords.length}/{gitLimits.commandHistory.maxEntries}
          </span>
          <button
            type="button"
            aria-label={t('git.commandHistory.refresh')}
            data-tip={t('git.commandHistory.refresh')}
            title={t('git.commandHistory.refresh')}
            disabled={loading}
            onClick={() => void load()}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="refresh" size={13} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            autoFocus
            aria-label={t('common.close')}
            data-tip={t('common.close')}
            title={t('common.close')}
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg"
          >
            <Icon name="close" size={14} />
          </button>
        </header>
        <div
          ref={scroll}
          className="min-h-0 flex-1 overflow-y-auto bg-bg/40 font-mono text-xs"
          onScroll={(event) => {
            const node = event.currentTarget
            keepAtBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48
          }}
        >
          {loadFailed ? (
            <div
              role="alert"
              className="m-4 rounded border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
            >
              {t('error.git.commandHistoryReadFailed')}
            </div>
          ) : loading && records.length === 0 ? (
            <p className="p-5 text-sm text-muted">{t('git.commandHistory.loading')}</p>
          ) : visibleRecords.length === 0 ? (
            <p className="p-5 text-sm text-muted">{t('git.commandHistory.empty')}</p>
          ) : (
            <div
              aria-live="polite"
              aria-relevant="additions text"
              className="divide-y divide-line-soft"
            >
              {visibleRecords.map(({ record, operationType }) => (
                <article key={record.id} className="min-w-0 px-4 py-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <time
                      dateTime={new Date(record.startedAt).toISOString()}
                      className="inline-flex h-5 shrink-0 items-center rounded border border-line-soft bg-panel px-1.5 text-[10px] tabular-nums text-muted"
                      title={new Date(record.startedAt).toLocaleString(locale, {
                        dateStyle: 'full',
                        timeStyle: 'medium',
                      })}
                    >
                      {formatTimestamp(record.startedAt, locale)}
                    </time>
                    <span className="inline-flex h-5 shrink-0 items-center rounded border border-accent/30 bg-accent/10 px-1.5 text-[10px] font-bold tracking-wide text-accent">
                      {operationType.toUpperCase()}
                    </span>
                  </div>
                  <pre className="mt-1.5 min-w-0 whitespace-pre-wrap break-all font-semibold text-accent [overflow-wrap:anywhere]">
                    $ {record.command}
                  </pre>
                  {record.stdout ? (
                    <section
                      className="mt-1 border-l border-line-soft pl-2"
                      aria-label={t('git.commandHistory.output')}
                    >
                      <pre className="whitespace-pre-wrap break-all text-2xs leading-4 text-fg/90 [overflow-wrap:anywhere]">
                        {record.stdout}
                      </pre>
                    </section>
                  ) : null}
                  {record.stderr ? (
                    <section
                      className="mt-1 border-l border-warning/40 pl-2"
                      aria-label={t('git.commandHistory.errors')}
                    >
                      <pre className="whitespace-pre-wrap break-all text-2xs leading-4 text-warning [overflow-wrap:anywhere]">
                        {record.stderr}
                      </pre>
                    </section>
                  ) : null}
                  <div
                    className={`mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-2xs ${
                      record.status === 'success'
                        ? 'text-success'
                        : record.status === 'running'
                          ? 'text-accent'
                          : 'text-danger'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {record.status === 'running' ? (
                        <Icon name="spinner" size={11} className="animate-spin" />
                      ) : null}
                      <strong className="font-semibold">{t(statusKey(record.status))}</strong>
                    </span>
                    {record.status !== 'running' ? (
                      <span>
                        {t('git.commandHistory.duration', { duration: record.durationMs })}
                      </span>
                    ) : null}
                    {record.exitCode !== null ? (
                      <span>{t('git.commandHistory.exitCode', { code: record.exitCode })}</span>
                    ) : null}
                    {record.result ? (
                      <span className="break-all font-medium">{record.result}</span>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
