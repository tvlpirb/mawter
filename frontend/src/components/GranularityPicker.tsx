import type { Granularity } from '../stats'
import { SegmentedControl } from './SegmentedControl'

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
    <SegmentedControl
      ariaLabel="Chart period"
      value={value}
      onChange={onChange}
      options={PERIODS}
    />
  )
}
