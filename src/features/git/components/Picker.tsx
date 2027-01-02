import { type MouseEvent, type ReactNode, useLayoutEffect, useState } from 'react'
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
  /** Large lists can supply their visible value separately and build options only on open. */
  options: PickerOption[] | (() => PickerOption[])
  valueLabel?: string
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
  align?: 'start' | 'end'
  minMenuWidth?: number
  maxMenuWidth?: number
  menuLayer?: number
}

/** Single and multiple selectors share activation, focus and portal lifetime. */
export function usePickerMenu(searchable: boolean, minWidth: number, maxWidth = Infinity) {
  const [menu, setMenu] = useState<{
    anchor: HTMLButtonElement
    x: number
    y: number
    width: number
    focusFirstOnOpen: boolean
    context?: MenuItem[]
  } | null>(null)
  useLayoutEffect(() => {
    // Portals do not inherit disabled state from the trigger's fieldset.
    if (menu?.anchor.matches(':disabled')) setMenu(null)
  })
  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    if (menu) return setMenu(null)
    const anchor = event.currentTarget
    const rect = anchor.getBoundingClientRect()
    setMenu({
      anchor,
      x: rect.left,
      y: rect.bottom + 4,
      width: Math.min(
        maxWidth,
        Math.max(0, window.innerWidth - 16),
        Math.max(minWidth, rect.width),
      ),
      focusFirstOnOpen: !searchable && event.detail === 0,
    })
  }
  const close = () => {
    setMenu(null)
    menu?.anchor.focus({ preventScroll: true })
  }
  return { menu, setMenu, toggle, close }
}

/** Compact selector for references and fixed application choices. */
export function Picker({
  label,
  value,
  options: source,
  valueLabel,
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
  align,
  minMenuWidth = 190,
  maxMenuWidth = 240,
  menuLayer,
}: PickerProps) {
  const { menu, setMenu, toggle, close } = usePickerMenu(searchable, minMenuWidth, maxMenuWidth)
  const options = typeof source === 'function' ? (menu ? source() : []) : source
  const current = options.find((option) => option.id === value)
  const currentLabel = valueLabel ?? current?.label ?? value
  const items = (): MenuItem[] => {
    const menuOptions =
      selectedFirst && current
        ? [current, ...options.filter((option) => option.id !== current.id)]
        : options
    return menuOptions.map((option) => ({
      label: option.label,
      description: option.description,
      tone: option.tone,
      checked: option.id === value,
      onClick: () => {
        if (option.id !== value) onPick(option.id)
      },
      onContextMenu:
        menu && option.contextItems
          ? (position) =>
              setMenu({
                ...menu,
                ...position,
                width: Math.min(190, Math.max(0, window.innerWidth - 16)),
                focusFirstOnOpen: false,
                context: option.contextItems,
              })
          : undefined,
    }))
  }
  const accessibleLabel = buttonLabel ?? (label || current?.label || value)

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        data-tip={trigger ? accessibleLabel : (tip ?? currentLabel)}
        aria-label={accessibleLabel}
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        onClick={toggle}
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
          align={align}
          x={menu.x}
          layer={menuLayer}
          y={menu.y}
          items={menu.context ?? items()}
          searchLabel={searchable && !menu.context ? label : undefined}
          maxHeight={300}
          pageSize={100}
          width={menu.width}
          minWidth={menu.width}
          anchor={menu.context ? null : menu.anchor}
          focusFirstOnOpen={menu.focusFirstOnOpen}
          onClose={close}
        />
      ) : null}
    </>
  )
}
