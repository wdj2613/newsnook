import type { ChangeEvent, ReactNode } from 'react'

interface FieldProps {
  label: string
  value: string
  placeholder?: string
  type?: 'text' | 'password' | 'number'
  min?: number
  max?: number
  onChange: (value: string) => void
  onBlur?: () => void
  suffix?: ReactNode
  ariaLabel?: string
}

/**
 * 设置页里的文本输入：标签用 13px 次级色，输入区用 sunken 底、12px 圆角。
 * 只有这里定义输入框几何；页面不得再自写高度与描边。
 */
export function SettingsField({
  label,
  value,
  placeholder,
  type = 'text',
  min,
  max,
  onChange,
  onBlur,
  suffix,
  ariaLabel,
}: FieldProps) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-body text-label text-secondary">{label}</span>
      <span className="flex min-h-11 items-center rounded-control bg-sunken px-3.5 focus-within:outline focus-within:outline-2 focus-within:outline-accent">
        <input
          type={type}
          value={value}
          aria-label={ariaLabel ?? label}
          placeholder={placeholder}
          min={min}
          max={max}
          inputMode={type === 'number' ? 'numeric' : undefined}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
          onBlur={onBlur}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-ui text-primary outline-none placeholder:text-secondary/65"
        />
        {suffix}
      </span>
    </label>
  )
}

interface TextAreaFieldProps {
  label: string
  value: string
  placeholder?: string
  rows?: number
  onChange: (value: string) => void
}

/** 多行输入：域名规则、备注等长文本。 */
export function SettingsTextArea({
  label,
  value,
  placeholder,
  rows = 2,
  onChange,
}: TextAreaFieldProps) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-body text-label text-secondary">{label}</span>
      <textarea
        rows={rows}
        value={value}
        aria-label={label}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-control bg-sunken px-3.5 py-3 text-ui leading-relaxed text-primary outline-none placeholder:text-secondary/65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      />
    </label>
  )
}

/** 表单块之间的统一间距。 */
export function SettingsFieldStack({ children }: { children: ReactNode }) {
  return <div className="page-x space-y-3 py-3">{children}</div>
}
