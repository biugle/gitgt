import type { ConfirmDetail } from '../store/ui'
import { useT } from '../i18n'

export function GitDestructiveList({
  label,
  details,
  omitted = [],
  className = 'mt-3 max-h-[34vh] flex-1',
}: {
  label: string
  details: ConfirmDetail[]
  omitted?: ConfirmDetail[]
  className?: string
}) {
  const t = useT()
  const visible = details.slice(0, 100)
  const overflow = [...details.slice(100), ...omitted]
  const overflowLabel = t('git.cleanup.omittedCount', { count: overflow.length })
  const overflowText = overflow
    .map((detail) => (typeof detail === 'string' ? detail : detail.label))
    .join('\n')
  return (
    <div
      className={`flex min-h-0 flex-col overflow-hidden rounded border border-line-soft bg-bg/50 ${className}`}
    >
      <div role="list" aria-label={label} className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {visible.map((detail, index) => {
          const label = typeof detail === 'string' ? detail : detail.label
          const tone = typeof detail === 'string' ? 'default' : (detail.tone ?? 'default')
          const color =
            tone === 'remote' || tone === 'removed'
              ? 'font-semibold text-danger/90'
              : tone === 'added'
                ? 'font-medium text-success'
                : tone === 'updated'
                  ? 'font-medium text-accent'
                  : 'font-normal text-warning'
          return (
            <div
              role="listitem"
              key={`${label}:${index}`}
              className={`break-all py-0.5 text-sm ${color}`}
              title={label}
            >
              {label}
            </div>
          )
        })}
      </div>
      {overflow.length ? (
        <div className="flex h-8 shrink-0 items-center justify-end border-t border-line-soft px-2">
          <span
            role="note"
            tabIndex={0}
            aria-label={`${label}: ${overflowLabel}`}
            data-tip={overflowText}
            data-tip-interactive="true"
            data-tip-omitted="true"
            className="inline-flex h-5 max-w-full items-center rounded-full border border-danger/45 bg-danger/10 px-2 text-2xs font-semibold tabular-nums text-danger outline-none hover:bg-danger/15 focus-visible:ring-1 focus-visible:ring-danger"
          >
            {overflowLabel}
          </span>
        </div>
      ) : null}
    </div>
  )
}
