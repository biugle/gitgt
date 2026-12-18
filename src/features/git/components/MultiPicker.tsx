import { useRef, useState } from 'react'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { Icon } from './Icon'
import { settingsPicker } from './SettingsControls'

export type MultiPickerOption = { id: string; label: string }

export function MultiPicker({
  label,
  value,
  options,
  onPick,
  disabled,
  emptyLabel,
  emptyMenuLabel,
  className,
  searchable = false,
  maxSelected,
}: {
  label: string
  value: string[]
  options: MultiPickerOption[]
  onPick: (values: string[]) => void
  disabled?: boolean
  emptyLabel: string
  emptyMenuLabel: string
  className?: string
  searchable?: boolean
  maxSelected?: number
}) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; width: number } | null>(null)
  const labels = value.map((id) => options.find((option) => option.id === id)?.label ?? id)
  const summary = labels.length ? labels.join(', ') : emptyLabel
  const title = maxSelected === undefined ? summary : `${summary} (${value.length}/${maxSelected})`
  const items: MenuItem[] = options.length
    ? options.map((option) => {
        const checked = value.includes(option.id)
        return {
          label: option.label,
          checked,
          checkOnly: true,
          keepOpen: true,
          disabled: !checked && maxSelected !== undefined && value.length >= maxSelected,
          onClick: () =>
            onPick(checked ? value.filter((id) => id !== option.id) : [...value, option.id]),
        }
      })
    : [{ label: emptyMenuLabel, disabled: true, onClick: () => {} }]

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        className={`${settingsPicker} w-full cursor-pointer ${className ?? ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        data-tip={title}
        title={title}
        onClick={() => {
          if (menu) {
            setMenu(null)
            return
          }
          const rect = buttonRef.current?.getBoundingClientRect()
          if (rect)
            setMenu({
              x: rect.left,
              y: rect.bottom + 4,
              width: Math.max(220, rect.width),
            })
        }}
      >
        <span className="min-w-0 flex-1 truncate text-left">{summary}</span>
        {maxSelected !== undefined ? (
          <span className="ml-auto min-w-[3.5rem] shrink-0 text-right text-2xs tabular-nums text-muted">
            {value.length}/{maxSelected}
          </span>
        ) : null}
        <Icon name="chevron-down" size={10} className="shrink-0 text-muted/70" />
      </button>
      {menu ? (
        <ContextMenu
          {...menu}
          items={items}
          onClose={() => {
            setMenu(null)
            buttonRef.current?.focus()
          }}
          anchor={buttonRef.current}
          searchLabel={searchable ? label : undefined}
          maxHeight={300}
          pageSize={100}
        />
      ) : null}
    </>
  )
}
