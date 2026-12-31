import { useState } from 'react'
import { formatTime } from '../../../shared/date-format'
import { isCompositionKey } from '../../../shared/keyboard'
import { currentLocale, t } from '../i18n'
import { absoluteTime } from '../lib/format'
import { gitCommitDay } from '../lib/gitGraphFiles'
import type { GitGraphCommit } from '../lib/ipc'
import type { GraphLayoutRow } from '../lib/gitGraphLayout'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { useSettings } from '../store/settings'
import { Picker } from './Picker'
import { Icon } from './Icon'

/** The page offset is zero-based. Only real commits count towards this inclusive range. */
export function graphRange(offset: number, count: number) {
  return count ? `${offset + 1}–${offset + count}` : '0'
}

/** During an asynchronous reorder the arrow describes the currently drawn rows. */
export function GraphDateColumn({
  ascending,
  displayed = ascending,
  loading,
  disabled,
  change,
}: {
  ascending: boolean
  displayed?: boolean
  loading?: boolean
  disabled?: boolean
  change: (oldestFirst: boolean) => void
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const order = t(displayed ? 'git.graph.oldest' : 'git.graph.newest')
  const label = t('git.graph.date')
  return (
    <span
      role="columnheader"
      aria-sort={displayed ? 'ascending' : 'descending'}
      className="relative min-w-0 h-full p-0"
      onContextMenu={
        disabled
          ? undefined
          : (event) => {
              event.preventDefault()
              event.stopPropagation()
              setMenu({ x: event.clientX, y: event.clientY })
            }
      }
    >
      <button
        type="button"
        className="absolute inset-0 flex min-w-0 items-center justify-between gap-1 rounded px-2 text-left text-muted hover:bg-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
        disabled={disabled}
        aria-label={order}
        data-tip={order}
        title={order}
        onClick={() => change(!ascending)}
      >
        <span className="min-w-0 truncate" title={label}>
          {label}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <Icon name={displayed ? 'arrow-down' : 'arrow-up'} size={14} />
          {loading && (
            <span
              role="status"
              aria-live="polite"
              data-git-graph-sort-loading
              data-tip={t('git.graph.loading')}
              title={t('git.graph.loading')}
              className="flex items-center"
            >
              <Icon name="spinner" size={12} className="animate-spin" />
              <span className="sr-only">{t('git.graph.loading')}</span>
            </span>
          )}
        </span>
      </button>
      {menu && (
        <ContextMenu
          {...menu}
          items={[
            {
              label: t('git.graph.newest'),
              icon: 'arrow-up',
              checked: !ascending,
              checkOnly: true,
              onClick: () => change(false),
            },
            {
              label: t('git.graph.oldest'),
              icon: 'arrow-down',
              checked: ascending,
              checkOnly: true,
              onClick: () => change(true),
            },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </span>
  )
}

export function GraphDate({ time }: { time: number }) {
  const day = gitCommitDay(time)
  const full = absoluteTime(time)
  return (
    <span
      className={`truncate px-2 ${day === 'today' ? 'text-fg-emphasis-light' : 'text-muted'}`}
      title={full}
    >
      {day
        ? t(`git.graph.${day}`, { time: formatTime(new Date(time * 1000), currentLocale()) })
        : full}
    </span>
  )
}

type Copy = (text: string, label: string) => void

function formatCommitInfo(commit: GitGraphCommit) {
  const by = commit.email ? `${commit.author} <${commit.email}>` : commit.author
  return [commit.subject, commit.sha, by, absoluteTime(commit.time)].join('\n')
}

/** Limit copying to focused graph rows and always use their displayed order. */
export function copyGraphRows(
  event: React.ClipboardEvent | React.KeyboardEvent,
  rows: GraphLayoutRow[],
  selected: Set<string>,
  copy: Copy,
  cancelMessage?: () => void,
) {
  if (event.defaultPrevented || document.getSelection()?.isCollapsed === false) return
  const target = event.target as HTMLElement
  const control = target.closest('input,textarea,select,button,[contenteditable]')
  if (target.isContentEditable || (control && control !== event.currentTarget)) return
  if ('key' in event) {
    const mac = navigator.platform.includes('Mac')
    if (
      event.key.toLowerCase() !== 'c' ||
      event.altKey ||
      event.shiftKey ||
      event.metaKey !== mac ||
      event.ctrlKey === mac ||
      isCompositionKey(event.nativeEvent)
    )
      return
  }
  const items = rows.filter((row) => selected.has(row.commit.sha))
  if (!items.length) return
  event.preventDefault()
  const text = items.map((row) => formatCommitInfo(row.commit)).join('\n\n')
  if ('clipboardData' in event && event.clipboardData) {
    cancelMessage?.()
    event.clipboardData.setData('text/plain', text)
  } else copy(text, t('git.graph.copy'))
}

export function graphCopyItems(
  commit: GitGraphCommit,
  labels: string[],
  copy: Copy,
  copyMessage?: () => void,
): MenuItem[] {
  return [
    {
      label: t('git.graph.copy'),
      onClick: () => copy(formatCommitInfo(commit), t('git.graph.copy')),
    },
    {
      label: t('git.graph.copyShownLabels'),
      disabled: !labels.length,
      onClick: () => copy(labels.join(' '), t('git.graph.copyShownLabels')),
    },
    copyMessage
      ? { label: t('git.graph.copyMessage'), onClick: copyMessage }
      : {
          label: t('git.graph.copySubject'),
          onClick: () => copy(commit.subject, t('git.graph.copySubject')),
        },
    { label: t('git.graph.copySha'), onClick: () => copy(commit.sha, t('git.graph.copySha')) },
    {
      label: t('git.graph.copyCommitId'),
      onClick: () => copy(commit.sha.slice(0, 8), t('git.graph.copyCommitId')),
    },
  ]
}

export function useGraphRowHeight() {
  return useSettings((s) => ({ compact: 22, default: 28, comfortable: 36 })[s.graphDensity])
}

export function GraphDensityPicker() {
  const density = useSettings((s) => s.graphDensity)
  return (
    <Picker
      label={t('git.graph.density')}
      value={density}
      trigger={
        <Icon
          name={density === 'compact' ? 'list' : density === 'default' ? 'format' : 'line-height'}
          size={15}
        />
      }
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg disabled:opacity-40"
      onPick={(value) => useSettings.getState().patch({ graphDensity: value as typeof density })}
      options={[
        { id: 'compact', label: t('git.graph.compact') },
        { id: 'default', label: t('git.graph.default') },
        { id: 'comfortable', label: t('git.graph.comfortable') },
      ]}
    />
  )
}
