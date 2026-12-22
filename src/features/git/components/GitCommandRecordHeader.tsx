import { formatTimestamp } from '../../../shared/date-format'
import { useLocale, useT } from '../i18n'
import {
  commandResultKey,
  commandSummary,
  historyOperationLabel,
  operationTone,
  type CommandResultKind,
} from '../lib/gitCommandHistory'
import { Icon } from './Icon'

const operationToneClass = {
  routine: 'border-info/35 bg-info/10 text-info',
  change: 'border-accent/40 bg-accent/10 text-accent',
  danger: 'border-danger/40 bg-danger/10 text-danger',
} as const

const resultToneClass: Record<CommandResultKind, string> = {
  success: 'border-success/40 bg-success/10 text-success',
  failure: 'border-danger/45 bg-danger/10 text-danger',
  cancelled: 'border-warning/45 bg-warning/10 text-warning',
  aborted: 'border-accent/45 bg-accent/10 text-accent',
  other: 'border-line-soft bg-panel text-muted',
}

export function GitCommandRecordHeader({
  startedAt,
  operationType,
  command,
  result,
  expanded = false,
  controlsId,
  onToggle,
  onCopy,
}: {
  startedAt: number
  operationType?: string
  command?: string
  result: CommandResultKind
  expanded?: boolean
  controlsId?: string
  onToggle?: () => void
  onCopy?: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const fullTime = new Date(startedAt).toLocaleString(locale, {
    dateStyle: 'full',
    timeStyle: 'medium',
  })
  const summary = command ? commandSummary(command) : ''
  const tone = operationTone({ command: command ?? '', operationType: operationType ?? '' })
  const content = (
    <>
      <time
        dateTime={new Date(startedAt).toISOString()}
        className="inline-flex h-5 shrink-0 items-center rounded border border-line-soft bg-panel px-1.5 text-[10px] tabular-nums text-muted"
        data-tip={fullTime}
        title={fullTime}
      >
        {formatTimestamp(startedAt, locale)}
      </time>
      {operationType ? (
        <span
          className={`inline-flex h-5 shrink-0 items-center rounded border px-1.5 text-[10px] font-bold tracking-wide ${operationToneClass[tone]}`}
          title={operationType}
        >
          {historyOperationLabel(operationType, t)}
        </span>
      ) : null}
      {summary ? (
        <span
          className="min-w-0 flex-1 truncate text-left text-xs text-fg/90"
          data-tip={command}
          title={command}
        >
          {summary}
        </span>
      ) : null}
      <span
        className={`inline-flex h-5 shrink-0 items-center rounded border px-1.5 text-[10px] font-bold tracking-wide ${resultToneClass[result]}`}
      >
        {t(commandResultKey(result))}
      </span>
    </>
  )

  return (
    <div className="relative min-w-0" data-command-record-header>
      {onToggle ? (
        <button
          type="button"
          className="relative flex min-h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded px-1 pr-16 text-left hover:bg-hover focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
          aria-expanded={expanded}
          aria-controls={controlsId}
          onClick={onToggle}
        >
          {content}
          <span
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted"
            data-tip={t(expanded ? 'git.commandHistory.collapse' : 'git.commandHistory.expand')}
            title={t(expanded ? 'git.commandHistory.collapse' : 'git.commandHistory.expand')}
            aria-hidden="true"
          >
            <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={13} />
          </span>
        </button>
      ) : (
        <div className="flex min-h-8 min-w-0 items-center gap-2 px-1" data-command-record-summary>
          {content}
        </div>
      )}
      {onCopy ? (
        <button
          type="button"
          className="absolute right-8 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
          aria-label={t('git.commandHistory.copyRecord')}
          data-tip={t('git.commandHistory.copyRecord')}
          title={t('git.commandHistory.copyRecord')}
          onClick={onCopy}
        >
          <Icon name="copy" size={12} />
        </button>
      ) : null}
    </div>
  )
}
