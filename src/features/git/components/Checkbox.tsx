import '../../../shared/checkbox.css'
import { Icon } from './Icon'

/** Shared compact checkbox for Git rows, dialogs and toolbars. Uses the current theme accent. */
export function Checkbox({
  checked,
  label,
  disabled = false,
  showTip = false,
  onChange,
}: {
  checked: boolean | 'mixed'
  label: string
  disabled?: boolean
  showTip?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <span
      data-checkbox-control
      className="checkbox-control"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <input
        type="checkbox"
        checked={checked === true}
        ref={(input) => {
          if (input) input.indeterminate = checked === 'mixed'
        }}
        aria-checked={checked === 'mixed' ? 'mixed' : checked}
        aria-label={label}
        data-tip={showTip ? label : undefined}
        disabled={disabled}
        onChange={(event) => {
          if (!disabled) onChange(event.target.checked)
        }}
      />
      <Icon
        name={checked === 'mixed' ? 'minus' : 'check'}
        size={12}
        strokeWidth={2.5}
        className="checkbox-mark"
      />
    </span>
  )
}
