import type { CSSProperties, ReactNode } from 'react'

export type SegmentedOption<T extends string> = {
  value: T
  label: ReactNode
  disabled?: boolean
}

type Props<T extends string> = {
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
  ariaLabel: string
  /** `tablist` for tabs, `group` for toggle buttons. */
  role?: 'tablist' | 'group'
  className?: string
}

/**
 * A segmented control whose active background slides between options instead
 * of jumping. Options share equal width so the indicator can animate.
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  role = 'tablist',
  className,
}: Props<T>) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  )
  const asTabs = role === 'tablist'
  const style = {
    '--segments': options.length,
    '--index': index,
  } as CSSProperties

  return (
    <div
      className={`segmented segmented--animated${className ? ` ${className}` : ''}`}
      role={role}
      aria-label={ariaLabel}
      style={style}
    >
      <span className="segmented__indicator" aria-hidden="true" />
      {options.map((option) => {
        const active = option.value === value
        const pressed = asTabs
          ? { role: 'tab', 'aria-selected': active }
          : { 'aria-pressed': active }
        return (
          <button
            key={option.value}
            type="button"
            {...pressed}
            disabled={option.disabled}
            className={`segmented__item${active ? ' segmented__item--active' : ''}`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
