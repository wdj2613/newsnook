import { haptics } from '../lib/haptics'

interface Option<T> {
  label: string
  value: T
}

interface Props<T> {
  label: string
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
}

/** 2–5 个短选项的互斥选择；选中项用强调色下划线，文字保持主文字色。 */
export function SegmentedControl<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: Props<T>) {
  return (
    <div role="group" aria-label={label} className="ui-segmented">
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (!active) {
                void haptics.tick()
                onChange(option.value)
              }
            }}
            className="ui-segment"
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
