import { haptics } from '../lib/haptics'

interface Props {
  checked: boolean
  label: string
  disabled?: boolean
  onChange: () => void
}

/** 所有开 / 关统一用这个开关：视觉 40×24，命中区 44×44。 */
export function ToggleSwitch({ checked, label, disabled, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        if (!disabled) {
          void haptics.toggle()
          onChange()
        }
      }}
      className="ui-switch"
    >
      <span className="ui-switch-track" aria-hidden="true">
        <span className="ui-switch-thumb" />
      </span>
    </button>
  )
}
