import { TIME_RANGES, type TimeRange } from '../time-range'

type Props = {
  value: TimeRange
  onChange: (range: TimeRange) => void
}

export function TimeRangePicker({ value, onChange }: Props) {
  return (
    <div className="segmented" role="tablist" aria-label="Time range">
      {TIME_RANGES.map((range) => (
        <button
          key={range.value}
          type="button"
          role="tab"
          aria-selected={value === range.value}
          className={`segmented__item${value === range.value ? ' segmented__item--active' : ''}`}
          onClick={() => onChange(range.value)}
        >
          {range.label}
        </button>
      ))}
    </div>
  )
}
