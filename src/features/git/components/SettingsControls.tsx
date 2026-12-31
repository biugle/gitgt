import type { ReactNode } from 'react'
import { Checkbox } from './Checkbox'
import { Icon } from './Icon'

export const settingsInput =
  'h-8 w-full rounded-[var(--r-control)] border border-line bg-bg px-2 text-sm outline-none placeholder:text-muted placeholder:opacity-100 focus:border-accent disabled:cursor-not-allowed disabled:opacity-40'
export const settingsPicker =
  'flex h-8 min-w-0 items-center justify-between gap-2 rounded-[var(--r-control)] border border-line bg-bg px-2 text-sm text-fg outline-none hover:bg-hover focus-visible:border-accent disabled:cursor-not-allowed disabled:opacity-40'
export const compactInput = settingsInput.replace('h-8', 'h-7').replace('text-sm', 'text-xs')
/** Bounded selectors for filters/toolbars; long selected values truncate in the trigger. */
export const filterPicker = `${settingsPicker} min-w-0 max-w-[240px]`
export const compactFilterPicker = filterPicker.replace('h-8', 'h-7').replace('text-sm', 'text-xs')
export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-8 border-b border-line/60 px-4 py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <div
          className="git-label-two text-sm text-fg"
          title={typeof label === 'string' ? label : undefined}
        >
          {label}
        </div>
      </div>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  )
}

export function HelpTip({
  label,
  text,
  large = false,
}: {
  label: string
  text: string
  large?: boolean
}) {
  return (
    <span
      role="img"
      tabIndex={0}
      className={`flex shrink-0 cursor-help items-center justify-center rounded text-muted hover:bg-hover hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${large ? 'h-6 w-6' : 'h-5 w-5'}`}
      aria-label={label}
      data-tip={text}
      title={text}
    >
      <Icon name="help-circle" size={large ? 15 : 14} />
    </span>
  )
}

/** A settings group: title + an outlined card (cards keep a page from stretching into one long row) */
export function Card({
  title,
  help,
  children,
}: {
  title?: string
  help?: string
  children: ReactNode
}) {
  return (
    <section className="mb-5">
      {title ? (
        <div className="mb-1.5 flex items-center gap-1 px-1">
          <h3 className="truncate text-xs font-medium text-fg/80" title={title}>
            {title}
          </h3>
          {help && <HelpTip label={title} text={help} />}
        </div>
      ) : null}
      <div className="overflow-hidden rounded-[var(--r-popup)] border border-line-soft bg-panel">
        {children}
      </div>
    </section>
  )
}

export function Toggle({
  value,
  onChange,
  disabled,
  ariaLabel,
  role,
}: {
  value: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  ariaLabel?: string
  role?: 'switch'
}) {
  return (
    <button
      onClick={() => onChange(!value)}
      disabled={disabled}
      type="button"
      role={role}
      aria-label={ariaLabel}
      className={`relative h-[18px] w-[32px] shrink-0 cursor-pointer rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        value ? 'bg-accent' : 'bg-active'
      }`}
      aria-pressed={role ? undefined : value}
      aria-checked={role ? value : undefined}
    >
      <span
        className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white transition-all ${
          value ? 'left-[16px]' : 'left-[2px]'
        }`}
      />
    </button>
  )
}

export const settingsButton =
  'git-settings-button flex h-7 min-w-0 max-w-full items-center justify-center rounded-[var(--r-control)] border border-line px-3 text-sm leading-none disabled:cursor-not-allowed'

export function SettingsChoices<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
  className,
  tabGroup,
}: {
  value: T
  options: { value: T; label: string; tooltip?: string }[]
  onChange: (value: T) => void
  disabled?: boolean
  label: string
  className?: string
  /** Use a focusable tab strip for options backed by a tabpanel. */
  tabGroup?: string
}) {
  return (
    <div
      role={tabGroup ? 'tablist' : 'group'}
      aria-label={label}
      className={
        tabGroup
          ? 'git-settings-tabs'
          : `flex gap-1 ${className ?? 'max-w-[300px] flex-wrap justify-end'}`
      }
      onKeyDown={
        tabGroup
          ? (event) => {
              if (disabled || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
                return
              const tabs = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
              )
              const index = tabs.findIndex((tab) => tab === event.target)
              if (index < 0) return
              let next: number
              switch (event.key) {
                case 'ArrowRight':
                  next = (index + 1) % tabs.length
                  break
                case 'ArrowLeft':
                  next = (index + tabs.length - 1) % tabs.length
                  break
                case 'Home':
                  next = 0
                  break
                case 'End':
                  next = tabs.length - 1
                  break
                default:
                  return
              }
              event.preventDefault()
              tabs[next].focus()
              tabs[next].click()
            }
          : undefined
      }
    >
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          role={tabGroup ? 'tab' : undefined}
          id={tabGroup && tabGroup + '-' + option.value}
          aria-controls={tabGroup && tabGroup + '-panel'}
          aria-selected={tabGroup ? value === option.value : undefined}
          tabIndex={tabGroup ? (value === option.value ? 0 : -1) : undefined}
          aria-pressed={tabGroup ? undefined : value === option.value}
          title={option.tooltip ?? option.label}
          disabled={disabled}
          className={
            tabGroup
              ? undefined
              : `min-w-0 max-w-full cursor-pointer rounded-[var(--r-control)] px-2 py-[3px] text-xs disabled:cursor-not-allowed disabled:opacity-40 ${value === option.value ? 'bg-accent/20 text-accent' : 'text-muted hover:bg-hover hover:text-fg'}`
          }
          onClick={() => onChange(option.value)}
        >
          <span
            className={
              className?.includes('git-settings-nav') ? 'min-w-0 truncate' : 'git-label-two'
            }
          >
            {option.label}
          </span>
        </button>
      ))}
    </div>
  )
}

export function OperationOption({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label
      className={`flex min-h-7 items-center gap-2 text-sm ${disabled ? 'cursor-not-allowed text-muted' : 'cursor-pointer text-fg'}`}
    >
      <Checkbox checked={checked} label={label} disabled={disabled} onChange={onChange} />
      <span className="git-label-two min-w-0" title={label}>
        {label}
      </span>
    </label>
  )
}
