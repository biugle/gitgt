import { type ReactNode, useRef, useState } from 'react'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { Icon } from './Icon'

type PickerOption = {
  id: string
  label: string
  description?: string
  tone?: 'accent' | 'emphasis' | 'emphasis-light'
  contextItems?: MenuItem[]
}

export type PickerProps = {
  label: string
  value: string
  options: PickerOption[]
  onPick: (id: string) => void
  disabled?: boolean
  hideLabel?: boolean
  tip?: string
  /** Optional leading icon alongside the current value and dropdown arrow. */
  icon?: ReactNode
  /** Replace the chip contents with a compact icon trigger. */
  trigger?: ReactNode
  /** Accessible name; also used as the tooltip for an icon-only trigger. */
  buttonLabel?: string
  className?: string
  searchable?: boolean
  /** Keep the active Git reference visible first while preserving the remaining order. */
  selectedFirst?: boolean
  /** Override the current value color when it represents a not-yet-created reference. */
  valueClassName?: string
  minMenuWidth?: number
  maxMenuWidth?: number
  menuLayer?: number
}

/** Compact selector for references and fixed application choices. */
export function Picker({
  label,
  value,
  options,
  onPick,
  disabled,
  hideLabel,
  tip,
  icon,
  trigger,
  buttonLabel,
  className,
  searchable = false,
  selectedFirst = false,
  valueClassName,
  minMenuWidth = 190,
  maxMenuWidth = 240,
  menuLayer,
}: PickerProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState<{
    x: number
    y: number
    width: number
    context?: MenuItem[]
  } | null>(null)
  const current = options.find((option) => option.id === value)
  const currentLabel = current?.label ?? value
  const menuOptions =
    selectedFirst && current
      ? [current, ...options.filter((option) => option.id !== current.id)]
      : options
  const items: MenuItem[] = menuOptions.map((option) => ({
    label: option.label,
    description: option.description,
    tone: option.tone,
    checked: option.id === value,
    onClick: () => {
      if (option.id !== value) onPick(option.id)
    },
    onContextMenu: option.contextItems
      ? (position) =>
          setMenu({
            ...position,
            width: Math.min(190, Math.max(0, window.innerWidth - 16)),
            context: option.contextItems,
          })
      : undefined,
  }))
  const accessibleLabel = buttonLabel ?? (label || current?.label || value)

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        data-tip={trigger ? accessibleLabel : (tip ?? currentLabel)}
        aria-label={accessibleLabel}
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        onClick={() => {
          if (menu) {
            setMenu(null)
            return
          }
          const rect = buttonRef.current?.getBoundingClientRect()
          if (rect) {
            const available = Math.max(0, window.innerWidth - 16)
            const maxWidth = Math.min(maxMenuWidth, available)
            const minWidth = Math.min(minMenuWidth, maxWidth)
            setMenu({
              x: rect.left,
              y: rect.bottom + 4,
              width: Math.min(maxWidth, Math.max(minWidth, rect.width)),
            })
          }
        }}
        className={`git-picker ${
          className ??
          (trigger
            ? 'flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--r-control)] text-muted transition-colors duration-fast hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40'
            : `flex h-7 min-w-0 ${icon ? '' : 'max-w-[190px]'} items-center gap-1.5 rounded-[var(--r-control)] px-2 text-xs text-muted transition-colors duration-fast hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40`)
        }`}
      >
        {trigger ?? (
          <>
            {icon ? (
              <span aria-hidden="true" className="flex shrink-0 items-center">
                {icon}
              </span>
            ) : null}
            {label && !hideLabel ? <span className="shrink-0 text-muted">{label}</span> : null}
            <span className={`min-w-0 truncate ${valueClassName ?? 'text-fg'}`}>
              {currentLabel}
            </span>
            <Icon name="chevron-down" size={10} className="shrink-0 text-muted/70" />
          </>
        )}
      </button>
      {menu ? (
        <ContextMenu
          x={menu.x}
          layer={menuLayer}
          y={menu.y}
          items={menu.context ?? items}
          searchLabel={searchable && !menu.context ? label : undefined}
          maxHeight={300}
          pageSize={100}
          width={menu.width}
          minWidth={menu.width}
          anchor={menu.context ? null : buttonRef.current}
          onClose={() => {
            setMenu(null)
            buttonRef.current?.focus()
          }}
        />
      ) : null}
    </>
  )
}
