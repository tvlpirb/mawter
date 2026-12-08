export type TimeRange = 'all' | 'year' | '6m' | 'month'

export const TIME_RANGES: { value: TimeRange; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'year', label: 'Year' },
  { value: '6m', label: '6m' },
  { value: 'month', label: 'Month' },
]

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function startOfMonth(year: number, month: number): string {
  return `${year}-${pad(month + 1)}-01`
}

/** The earliest inclusive `filled_at` date for a range, or null for all time. */
export function timeRangeStart(range: TimeRange): string | null {
  const now = new Date()
  switch (range) {
    case 'all':
      return null
    case 'year':
      return `${now.getFullYear()}-01-01`
    case '6m':
      return startOfMonth(now.getFullYear(), now.getMonth() - 6)
    case 'month':
      return startOfMonth(now.getFullYear(), now.getMonth())
  }
}

export function filterFillUpsByRange<T extends { filled_at: string }>(
  fillUps: T[],
  range: TimeRange,
): T[] {
  const start = timeRangeStart(range)
  if (start === null) {
    return fillUps
  }
  return fillUps.filter((fillUp) => fillUp.filled_at >= start)
}


export function filterMaintenanceByRange<T extends { performed_at: string }>(
  records: T[],
  range: TimeRange,
): T[] {
  const start = timeRangeStart(range)
  if (start === null) {
    return records
  }
  return records.filter((record) => record.performed_at >= start)
}
