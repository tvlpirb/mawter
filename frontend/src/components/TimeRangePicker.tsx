import { todayISO } from '../dates'
import { TIME_RANGES, timeRangeSpan, type TimeRange } from '../time-range'

type Props = {
  value: TimeRange
  onChange: (range: TimeRange) => void
  /** Custom window start (`YYYY-MM-DD`); empty is open-ended. */
  from?: string
  /** Custom window end (`YYYY-MM-DD`); empty is open-ended. */
  to?: string
  onFromChange?: (value: string) => void
  onToChange?: (value: string) => void
}

/** Preset period plus an optional custom start/end window. */
export function TimeRangePicker({
  value,
  onChange,
  from = '',
  to = '',
  onFromChange,
  onToChange,
}: Props) {
  const custom = value === 'custom'
  const invalid = Boolean(custom && from && to && from > to)
  const today = todayISO()

  const choose = (next: TimeRange) => {
    // Seed a custom window from the preset the user is leaving so the inputs
    // open on a meaningful span rather than empty.
    if (next === 'custom' && !from && !to) {
      const span = timeRangeSpan(value)
      onFromChange?.(span.from ?? '')
      onToChange?.(span.to ?? today)
    }
    onChange(next)
  }

  return (
    <div className="range-picker">
      <label className="range-picker__field">
        <span>Period</span>
        <select
          value={value}
          onChange={(event) => choose(event.target.value as TimeRange)}
        >
          {TIME_RANGES.map((range) => (
            <option key={range.value} value={range.value}>
              {range.label}
            </option>
          ))}
        </select>
      </label>

      {custom ? (
        <div className="range-picker__dates">
          <label className="range-picker__field">
            <span>From</span>
            <input
              type="date"
              value={from}
              max={to || today}
              aria-invalid={invalid}
              onChange={(event) => onFromChange?.(event.target.value)}
            />
          </label>
          <label className="range-picker__field">
            <span>To</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              max={today}
              aria-invalid={invalid}
              onChange={(event) => onToChange?.(event.target.value)}
            />
          </label>
        </div>
      ) : null}

      {invalid ? (
        <p className="field__error" role="alert">
          Start date must be on or before end date.
        </p>
      ) : null}
    </div>
  )
}
