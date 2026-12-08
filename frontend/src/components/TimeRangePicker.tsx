import { TIME_RANGES, type TimeRange } from '../time-range'
import { SegmentedControl } from './SegmentedControl'

type Props = {
  value: TimeRange
  onChange: (range: TimeRange) => void
}

export function TimeRangePicker({ value, onChange }: Props) {
  return (
    <SegmentedControl
      ariaLabel="Time range"
      value={value}
      onChange={onChange}
      options={TIME_RANGES.map((range) => ({
        value: range.value,
        label: range.label,
      }))}
    />
  )
}
