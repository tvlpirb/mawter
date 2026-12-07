import type { Granularity } from '../stats'

type Period = Extract<Granularity, 'week' | 'month'>

const PERIODS: { value: Period; label: string }[] = [
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
]

type Props = {
  value: Period
  onChange: (period: Period) => void
}

export function GranularityPicker({ value, onChange }: Props) {
  return (
    <div className="segmented" role="tablist" aria-label="Chart period">
      {PERIODS.map((period) => (
        <button
          key={period.value}
          type="button"
          role="tab"
          aria-selected={value === period.value}
          className={`segmented__item${value === period.value ? ' segmented__item--active' : ''}`}
          onClick={() => onChange(period.value)}
        >
          {period.label}
        </button>
      ))}
    </div>
  )
}
