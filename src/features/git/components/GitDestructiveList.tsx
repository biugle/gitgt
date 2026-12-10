import type { ConfirmDetail } from '../store/ui'

export function GitDestructiveList({
  label,
  details,
  className = 'mt-3 max-h-[34vh] flex-1',
}: {
  label: string
  details: ConfirmDetail[]
  className?: string
}) {
  return (
    <div
      role="list"
      aria-label={label}
      className={`min-h-0 overflow-y-auto rounded border border-line-soft bg-bg/50 px-3 py-2 ${className}`}
    >
      {details.map((detail, index) => {
        const label = typeof detail === 'string' ? detail : detail.label
        const remote = typeof detail !== 'string' && detail.tone === 'remote'
        return (
          <div
            role="listitem"
            key={`${label}:${index}`}
            className={`break-all py-0.5 text-sm ${remote ? 'font-semibold text-danger/90' : 'font-normal text-warning'}`}
            title={label}
          >
            {label}
          </div>
        )
      })}
    </div>
  )
}
