import { useEffect, useRef, useState } from 'react'
import type { RefVisibility } from '../../../shared/repository-views'
import { Icon } from './Icon'

/** Pointer singles/doubles commit once; keyboard activation remains immediate. */
export function RefVisibilityCheckbox({
  value,
  label,
  onChange,
  disabled = false,
}: {
  value: RefVisibility
  label: string
  disabled?: boolean
  onChange: (value: RefVisibility) => void
}) {
  const [preview, setPreview] = useState<RefVisibility | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const initial = useRef(value)
  useEffect(() => {
    setPreview(null)
    clearTimeout(timer.current)
    return () => clearTimeout(timer.current)
  }, [value, disabled])
  const shown = preview ?? value
  return (
    <button
      type="button"
      role="checkbox"
      disabled={disabled}
      aria-label={label}
      aria-checked={shown === 'local' ? 'mixed' : shown === 'all'}
      data-tip={label}
      className="flex h-7 shrink-0 items-center gap-2 whitespace-nowrap text-xs text-muted"
      onClick={(event) => {
        if (event.detail > 1) return
        initial.current = value
        const next = value === 'all' ? 'none' : 'all'
        if (!event.detail) {
          onChange(next)
          return
        }
        setPreview(next)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => {
          setPreview(null)
          onChange(next)
        }, 500)
      }}
      onDoubleClick={() => {
        clearTimeout(timer.current)
        const next = initial.current === 'local' ? 'none' : 'local'
        setPreview(null)
        onChange(next)
      }}
    >
      <span className={`git-ref-checkbox ${shown !== 'none' ? 'git-ref-checkbox-checked' : ''}`}>
        {shown !== 'none' ? (
          <Icon name={shown === 'local' ? 'minus' : 'check'} size={14} strokeWidth={3.5} />
        ) : null}
      </span>
      {label}
    </button>
  )
}
