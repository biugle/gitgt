import { isCompositionKey } from '../../../shared/keyboard'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { windowEvents } from '../../../lib/window-events'
import { useLocale, useT } from '../i18n'
import type { MessageKey } from '../i18n/types'
import { api, type GitCommandHistoryEntry } from '../lib/ipc'
import gitLimits from '../lib/gitUiLimits.json'
import { formatTimestamp } from '../../../shared/date-format'
import { copyText } from '../lib/clipboard'
import {
  commandResultKey,
  commandResultKind,
  historyOperation,
  historyOperationLabel,
  type CommandResultKind,
} from '../lib/gitCommandHistory'
import { reportGitError } from '../lib/gitErrors'
import { useUi } from '../store/ui'
import { Picker } from './Picker'
import { Icon } from './Icon'
import { GitCommandTranscript } from './GitCommandTranscript'
import { GitCommandRecordHeader } from './GitCommandRecordHeader'
import { dismissOnBackdrop } from './dialogBackdrop'
import { recordCapturedError } from '../../../lib/error-log-api'

type HistoryChanged = { root: string; record: GitCommandHistoryEntry; revision: number }
type HistoryCleared = { root: string; revision: number }
type ExpandMode = 'single' | 'multiple' | 'all'

const resultKinds: CommandResultKind[] = ['success', 'failure', 'cancelled', 'aborted', 'other']

function newestFirst(records: GitCommandHistoryEntry[]): GitCommandHistoryEntry[] {
  return records
    .slice()
    .sort((left, right) => right.startedAt - left.startedAt)
    .slice(0, gitLimits.commandHistory.maxEntries)
}

export function insertRecord(
  current: GitCommandHistoryEntry[],
  incoming: GitCommandHistoryEntry,
): GitCommandHistoryEntry[] {
  return newestFirst([incoming, ...current.filter((record) => record.id !== incoming.id)])
}

function mergeHistory(
  snapshot: GitCommandHistoryEntry[],
  live: GitCommandHistoryEntry[],
): GitCommandHistoryEntry[] {
  const merged = new Map(snapshot.map((record) => [record.id, record]))
  for (const record of live) merged.set(record.id, record)
  return newestFirst([...merged.values()])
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

export function GitCommandHistoryDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT()
  const locale = useLocale()
  const [records, setRecords] = useState<GitCommandHistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [clearing, setClearing] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [expandMode, setExpandMode] = useState<ExpandMode>('multiple')
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())
  const [operationFilter, setOperationFilter] = useState('all')
  const [resultFilter, setResultFilter] = useState<CommandResultKind | 'all'>('all')
  const scroll = useRef<HTMLDivElement>(null)
  const keepAtTop = useRef(true)
  const initialExpansion = useRef(false)
  const revision = useRef(0)
  const clearRevision = useRef(0)
  const clearVersion = useRef(0)
  const loadVersion = useRef(0)
  const projectGeneration = useRef(0)
  const recordRevisions = useRef(new Map<string, number>())
  const title = t('git.commandHistory.title')
  const projectName = root.split(/[\\/]/).filter(Boolean).at(-1) ?? root
  const historyRecords = records.flatMap((record) => {
    const operationType = historyOperation(record)
    return operationType ? [{ record, operationType, result: commandResultKind(record) }] : []
  })
  const operationTypes = new Set(historyRecords.map(({ operationType }) => operationType))
  if (operationFilter !== 'all') operationTypes.add(operationFilter)
  const operationOptions = [
    { id: 'all', label: t('git.commandHistory.allOperations') },
    ...[...operationTypes]
      .sort((left, right) => left.localeCompare(right))
      .map((operationType) => ({
        id: operationType,
        label: historyOperationLabel(operationType, t),
      })),
  ]
  const resultOptions = [
    { id: 'all', label: t('git.commandHistory.allResults') },
    ...resultKinds.map((result) => ({ id: result, label: t(commandResultKey(result)) })),
  ]
  const visibleRecords = historyRecords.filter(
    ({ operationType, result }) =>
      (operationFilter === 'all' || operationFilter === operationType) &&
      (resultFilter === 'all' || resultFilter === result),
  )
  const viewModeKey =
    expandMode === 'single'
      ? 'git.commandHistory.viewSingle'
      : expandMode === 'all'
        ? 'git.commandHistory.viewAll'
        : 'git.commandHistory.viewMultiple'
  const viewModeLabel = t(viewModeKey)
  const viewModeButtonLabel = `${viewModeLabel}: ${t('git.commandHistory.viewHint')}`

  const applySnapshot = (
    next: GitCommandHistoryEntry[],
    snapshotRevision: number,
    snapshotClearVersion: number,
  ) => {
    if (clearVersion.current !== snapshotClearVersion) return
    for (const record of next) {
      if (!recordRevisions.current.has(record.id)) recordRevisions.current.set(record.id, 0)
    }
    setRecords((current) =>
      revision.current === snapshotRevision ? newestFirst(next) : mergeHistory(next, current),
    )
  }

  const applyClear = (nextRevision: number) => {
    if (nextRevision <= clearRevision.current) return
    clearRevision.current = nextRevision
    clearVersion.current++
    revision.current++
    for (const [id, recordRevision] of recordRevisions.current) {
      if (recordRevision <= nextRevision) recordRevisions.current.delete(id)
    }
    setRecords((current) =>
      newestFirst(
        current.filter((record) => (recordRevisions.current.get(record.id) ?? 0) > nextRevision),
      ),
    )
    setExpandedIds(new Set())
    setOperationFilter('all')
    setResultFilter('all')
    setLoadFailed(false)
  }

  const load = async () => {
    const requestVersion = ++loadVersion.current
    const snapshotRevision = revision.current
    const snapshotClearVersion = clearVersion.current
    setLoading(true)
    setLoadFailed(false)
    try {
      const next = await api.gitCommandHistory(root)
      if (requestVersion === loadVersion.current)
        applySnapshot(next, snapshotRevision, snapshotClearVersion)
    } catch (error) {
      if (requestVersion === loadVersion.current) {
        recordCapturedError(
          error,
          'git-command-history-load',
          'Could not load Git command history.',
        )
        setLoadFailed(true)
      }
    } finally {
      if (requestVersion === loadVersion.current) setLoading(false)
    }
  }

  const clearHistory = async () => {
    if (clearing) return
    const actionRoot = root
    const actionGeneration = projectGeneration.current
    const confirmed = await useUi.getState().confirm({
      title: t('git.commandHistory.clearTitle'),
      message: t('git.commandHistory.clearMessage'),
      confirmText: t('git.commandHistory.clear'),
      danger: true,
    })
    if (!confirmed || actionGeneration !== projectGeneration.current) return
    setClearing(true)
    try {
      const nextRevision = await api.gitClearCommandHistory(actionRoot)
      if (actionGeneration === projectGeneration.current) applyClear(nextRevision)
    } catch (error) {
      if (actionGeneration === projectGeneration.current) reportGitError(error, actionRoot)
    } finally {
      if (actionGeneration === projectGeneration.current) setClearing(false)
    }
  }

  useLayoutEffect(() => {
    projectGeneration.current++
  }, [root])

  useEffect(() => {
    const events = new AbortController()
    const { signal } = events
    const requestVersion = ++loadVersion.current
    const listen = windowEvents(signal)
    initialExpansion.current = false
    setExpandedIds(new Set())
    setExpandMode('multiple')
    setOperationFilter('all')
    setResultFilter('all')
    setRecords([])
    setLoading(true)
    setClearing(false)
    setLoadFailed(false)
    keepAtTop.current = true
    revision.current = 0
    clearRevision.current = 0
    clearVersion.current = 0
    recordRevisions.current.clear()
    void (async () => {
      try {
        await listen<HistoryChanged>('git-command-history:changed', (event) => {
          if (event.payload.root !== root || event.payload.revision <= clearRevision.current) return
          recordRevisions.current.set(event.payload.record.id, event.payload.revision)
          revision.current++
          setRecords((current) => insertRecord(current, event.payload.record))
        })
      } catch (error) {
        // The snapshot below remains available, but log the failed live update subscription.
        if (!signal.aborted)
          recordCapturedError(
            error,
            'git-command-history-updates',
            'Could not subscribe to Git command history updates.',
            'warning',
          )
      }
      try {
        await listen<HistoryCleared>('git-command-history:cleared', (event) => {
          if (event.payload.root !== root) return
          applyClear(event.payload.revision)
        })
      } catch (error) {
        // A local clear still updates this dialog after the native command succeeds.
        if (!signal.aborted)
          recordCapturedError(
            error,
            'git-command-history-updates',
            'Could not subscribe to Git command history clear updates.',
            'warning',
          )
      }
      if (signal.aborted || requestVersion !== loadVersion.current) return
      const snapshotRevision = revision.current
      const snapshotClearVersion = clearVersion.current
      try {
        const next = await api.gitCommandHistory(root)
        if (!signal.aborted && requestVersion === loadVersion.current)
          applySnapshot(next, snapshotRevision, snapshotClearVersion)
      } catch (error) {
        if (!signal.aborted && requestVersion === loadVersion.current) {
          recordCapturedError(
            error,
            'git-command-history-load',
            'Could not load Git command history.',
          )
          setLoadFailed(true)
        }
      } finally {
        if (!signal.aborted && requestVersion === loadVersion.current) setLoading(false)
      }
    })()
    return () => {
      events.abort()
      if (requestVersion === loadVersion.current) loadVersion.current++
    }
  }, [root])

  useEffect(() => {
    const retainedIds = new Set(records.map((record) => record.id))
    for (const id of recordRevisions.current.keys()) {
      if (!retainedIds.has(id)) recordRevisions.current.delete(id)
    }
  }, [records])

  useEffect(() => {
    if (loading || initialExpansion.current || visibleRecords.length === 0) return
    initialExpansion.current = true
    setExpandedIds(new Set([visibleRecords[0].record.id]))
  }, [loading, visibleRecords])

  const changeExpandMode = (mode: string) => {
    const nextMode = mode as ExpandMode
    if (nextMode === expandMode) return
    if (nextMode === 'single') {
      setExpandedIds((current) => {
        if (expandMode === 'all')
          return new Set(visibleRecords.slice(0, 1).map(({ record }) => record.id))
        const firstExpanded = visibleRecords.find(({ record }) => current.has(record.id))
        return firstExpanded ? new Set([firstExpanded.record.id]) : new Set()
      })
    } else if (nextMode === 'multiple' && expandMode === 'all') {
      setExpandedIds(new Set(visibleRecords.slice(0, 1).map(({ record }) => record.id)))
    }
    setExpandMode(nextMode)
  }

  const toggleExpanded = (id: string) => {
    if (expandMode === 'all') {
      const next = new Set(visibleRecords.map(({ record }) => record.id))
      next.delete(id)
      setExpandedIds(next)
      setExpandMode('multiple')
      return
    }
    setExpandedIds((current) => {
      if (expandMode === 'single') return current.has(id) ? new Set() : new Set([id])
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  useLayoutEffect(() => {
    const node = scroll.current
    if (node && keepAtTop.current) node.scrollTop = 0
  }, [records, loading])

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
      data-shortcut-dialog
      onMouseDown={(event) => dismissOnBackdrop(event, onClose)}
      onKeyDown={(event) => {
        if (isCompositionKey(event.nativeEvent)) return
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
        <header className="flex shrink-0 flex-nowrap items-center gap-2 border-b border-line px-4 py-3">
          <Icon name="terminal-panel" size={17} className="shrink-0 text-accent" />
          <div className="min-w-[150px] flex-1">
            <h2 className="truncate text-sm font-semibold" title={title}>
              {title}
            </h2>
            <p className="truncate text-2xs text-muted" title={root}>
              {projectName} · {root}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('git.commandHistory.clear')}
            data-tip={t('git.commandHistory.clear')}
            title={t('git.commandHistory.clear')}
            disabled={loading || clearing}
            onClick={() => void clearHistory()}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon
              name={clearing ? 'spinner' : 'trash'}
              size={13}
              className={clearing ? 'animate-spin' : ''}
            />
          </button>
          <Picker
            label={t('git.commandHistory.operationFilter')}
            value={operationFilter}
            options={operationOptions}
            onPick={setOperationFilter}
            maxMenuWidth={260}
            className="git-picker flex h-7 max-w-[140px] min-w-0 shrink items-center gap-1 rounded-[var(--r-control)] px-1.5 text-xs text-muted hover:bg-hover hover:text-fg"
          />
          <Picker
            label={t('git.commandHistory.resultFilter')}
            value={resultFilter}
            options={resultOptions}
            onPick={(value) => setResultFilter(value as CommandResultKind | 'all')}
            maxMenuWidth={220}
            className="git-picker flex h-7 max-w-[140px] min-w-0 shrink items-center gap-1 rounded-[var(--r-control)] px-1.5 text-xs text-muted hover:bg-hover hover:text-fg"
          />
          <span className="shrink-0 text-2xs tabular-nums text-muted">
            {records.length}/{gitLimits.commandHistory.maxEntries}
          </span>
          <Picker
            label={t('git.commandHistory.viewHint')}
            buttonLabel={viewModeButtonLabel}
            value={expandMode}
            options={[
              { id: 'single', label: t('git.commandHistory.viewSingle') },
              { id: 'multiple', label: t('git.commandHistory.viewMultiple') },
              { id: 'all', label: t('git.commandHistory.viewAll') },
            ]}
            onPick={changeExpandMode}
            maxMenuWidth={240}
            trigger={
              <span className="flex items-center gap-0.5">
                <Icon name="list-view" size={14} />
                <Icon name="chevron-down" size={9} />
              </span>
            }
            className="git-picker flex h-7 w-8 shrink-0 items-center justify-center rounded-[var(--r-control)] text-muted hover:bg-hover hover:text-fg"
          />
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
            keepAtTop.current = event.currentTarget.scrollTop < 48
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
              {visibleRecords.map(({ record, operationType, result }) => {
                const expanded = expandMode === 'all' || expandedIds.has(record.id)
                const detailsId = `git-command-record-${record.id}`
                const copyRecord = () => {
                  const fields = [
                    `${formatTimestamp(record.startedAt, locale)} · ${historyOperationLabel(operationType, t)} · ${t(commandResultKey(result))}`,
                    `$ ${record.command}`,
                    record.stdout ? `${t('git.commandHistory.output')}:\n${record.stdout}` : '',
                    record.stderr ? `${t('git.commandHistory.errors')}:\n${record.stderr}` : '',
                    record.result ? `${t('git.commandHistory.result')}:\n${record.result}` : '',
                    record.status === 'running' || record.status === 'interrupted'
                      ? t(statusKey(record.status))
                      : '',
                    record.status !== 'running'
                      ? t('git.commandHistory.duration', { duration: record.durationMs })
                      : '',
                    record.exitCode !== null
                      ? t('git.commandHistory.exitCode', { code: record.exitCode })
                      : '',
                  ].filter(Boolean)
                  void copyText(fields.join('\n\n'), t('git.commandHistory.copyRecord'))
                }
                return (
                  <article
                    key={record.id}
                    className="min-w-0 px-3 py-2"
                    data-command-record
                    data-command-record-id={record.id}
                  >
                    <GitCommandRecordHeader
                      startedAt={record.startedAt}
                      operationType={operationType}
                      command={record.command}
                      result={result}
                      expanded={expanded}
                      controlsId={detailsId}
                      onToggle={() => toggleExpanded(record.id)}
                      onCopy={copyRecord}
                    />
                    {expanded ? (
                      <div
                        id={detailsId}
                        data-command-record-details
                        className="min-w-0 px-1 pb-1 pt-2"
                      >
                        <GitCommandTranscript
                          command={record.command}
                          stdout={record.stdout}
                          stderr={record.stderr}
                          outputLabel={t('git.commandHistory.output')}
                          errorLabel={t('git.commandHistory.errors')}
                          resultClassName={
                            record.status === 'success'
                              ? 'text-success'
                              : record.status === 'running'
                                ? 'text-accent'
                                : 'text-danger'
                          }
                          result={
                            <>
                              {record.status === 'running' || record.status === 'interrupted' ? (
                                <span className="inline-flex items-center gap-1">
                                  {record.status === 'running' ? (
                                    <Icon name="spinner" size={11} className="animate-spin" />
                                  ) : null}
                                  <strong className="font-semibold">
                                    {t(statusKey(record.status))}
                                  </strong>
                                </span>
                              ) : null}
                              {record.status !== 'running' ? (
                                <span>
                                  {t('git.commandHistory.duration', {
                                    duration: record.durationMs,
                                  })}
                                </span>
                              ) : null}
                              {record.exitCode !== null ? (
                                <span>
                                  {t('git.commandHistory.exitCode', { code: record.exitCode })}
                                </span>
                              ) : null}
                              {record.result ? (
                                <span className="break-all font-medium">{record.result}</span>
                              ) : null}
                            </>
                          }
                        />
                      </div>
                    ) : null}
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
