import { useState } from 'react'
import type { GitRebaseEntry } from '../lib/ipc'
import { rebaseGroups } from '../lib/rebaseSelection'
import { useT, currentLocale } from '../i18n'
import { Icon } from './Icon'
import { Checkbox } from './Checkbox'
export function RebaseCommitList({
  entries,
  selected,
  disabled,
  onSelect,
  onGroup,
  onAmend,
}: {
  entries: GitRebaseEntry[]
  selected: ReadonlySet<number>
  disabled: boolean
  onSelect: (
    index: number,
    event: Pick<React.MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>,
  ) => void
  onGroup: (indices: number[]) => void
  onAmend: (index: number, checked: boolean) => void
}) {
  const t = useT(),
    [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const groups = rebaseGroups(entries)
  return (
    <div
      role="grid"
      aria-multiselectable
      className="max-h-[280px] min-h-[160px] overflow-auto border-y border-line"
    >
      <div className="sticky top-0 z-10 grid h-7 grid-cols-[110px_110px_minmax(0,1fr)_120px] items-center gap-2 border-b border-line bg-panel px-3 text-xs font-semibold text-muted">
        <span>{t('git.graph.commitId')}</span>
        <span>{t('git.rebase.amend')}</span>
        <span>{t('git.graph.message')}</span>
        <span className="text-right">{t('git.graph.date')}</span>
      </div>
      {groups.map(({ first, last }) => {
        const group = entries[first],
          indices = Array.from({ length: last - first + 1 }, (_, offset) => first + offset),
          multiple = last > first
        return (
          <div key={group.sha}>
            {multiple ? (
              <div
                className="grid h-7 cursor-pointer grid-cols-[110px_110px_minmax(0,1fr)_120px] items-center gap-2 bg-panel-alt px-3 text-xs"
                role="row"
                aria-selected={indices.every((index) => selected.has(index))}
                onClick={() => onGroup(indices)}
              >
                <button
                  className="flex items-center gap-1"
                  aria-expanded={!collapsed.has(group.sha)}
                  title={t('git.rebase.group', { count: indices.length })}
                  onClick={(event) => {
                    event.stopPropagation()
                    setCollapsed((current) => {
                      const next = new Set(current)
                      if (next.has(group.sha)) next.delete(group.sha)
                      else next.add(group.sha)
                      return next
                    })
                  }}
                >
                  <Icon
                    name={collapsed.has(group.sha) ? 'chevron-right' : 'chevron-down'}
                    size={10}
                  />
                  <span>{t('git.rebase.group', { count: indices.length })}</span>
                </button>
                <span />
                <span className="truncate" title={group.subject}>
                  {group.subject} ({t('git.rebase.squashed', { count: last - first })})
                </span>
                <span />
              </div>
            ) : null}
            {!multiple || !collapsed.has(group.sha)
              ? indices.map((index) => {
                  const entry = entries[index]
                  return (
                    <div
                      key={entry.sha}
                      role="row"
                      tabIndex={0}
                      aria-selected={selected.has(index)}
                      className={`grid h-7 cursor-pointer grid-cols-[110px_110px_minmax(0,1fr)_120px] items-center gap-2 px-3 text-xs ${selected.has(index) ? 'bg-row-selected' : 'hover:bg-hover'}`}
                      onClick={(event) => onSelect(index, event)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') onSelect(index, event)
                      }}
                    >
                      <span className={`font-mono text-muted ${multiple ? 'pl-4' : ''}`}>
                        {entry.sha.slice(0, 8)}
                      </span>
                      <span>
                        <Checkbox
                          checked={entry.action === 'edit'}
                          disabled={disabled}
                          label={t('git.rebase.amend')}
                          onChange={(checked) => onAmend(index, checked)}
                        />
                      </span>
                      <span
                        className={`truncate ${entry.action === 'drop' ? 'line-through text-muted' : ''}`}
                        title={entry.message ?? entry.subject}
                      >
                        {(entry.message ?? entry.subject).split('\n', 1)[0]}
                      </span>
                      <span className="truncate text-right text-muted">
                        {new Date(entry.time * 1000).toLocaleDateString(currentLocale())}
                      </span>
                    </div>
                  )
                })
              : null}
          </div>
        )
      })}
    </div>
  )
}
