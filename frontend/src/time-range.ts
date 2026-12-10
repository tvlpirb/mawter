import { todayISO } from './dates'

export type TimeRange =
  | 'all'
  | 'year'
  | 'last-year'
  | '12m'
  | '6m'
  | '3m'
  | 'month'
  | 'custom'

export const TIME_RANGES: { value: TimeRange; label: string }[] = [
  { value: '12m', label: 'Last 12 months' },
  { value: '6m', label: 'Last 6 months' },
  { value: '3m', label: 'Last 3 months' },
  { value: 'month', label: 'This month' },
  { value: 'year', label: 'This year' },
  { value: 'last-year', label: 'Last year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom range' },
]

/** An inclusive date window; `null` bounds are open-ended. */
export type DateSpan = {
  from: string | null
  to: string | null
}

export function timeRangeLabel(range: TimeRange): string {
  return TIME_RANGES.find((entry) => entry.value === range)?.label ?? 'All time'
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function dateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The first day of the month `monthsBack` months before the current one. */
function startOfMonthOffset(monthsBack: number): string {
  const now = new Date()
  return dateString(new Date(now.getFullYear(), now.getMonth() - monthsBack, 1))
}

/**
 * The inclusive date window for a preset. Rolling presets are aligned to
 * calendar months so the monthly breakdown has clean buckets: "Last 12
 * months" is the current month plus the previous eleven.
 */
export function timeRangeSpan(
  range: TimeRange,
  customFrom = '',
  customTo = '',
): DateSpan {
  const now = new Date()
  const year = now.getFullYear()
  switch (range) {
    case 'all':
      return { from: null, to: null }
    case 'year':
      return { from: `${year}-01-01`, to: todayISO() }
    case 'last-year':
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }
    case '12m':
      return { from: startOfMonthOffset(11), to: todayISO() }
    case '6m':
      return { from: startOfMonthOffset(5), to: todayISO() }
    case '3m':
      return { from: startOfMonthOffset(2), to: todayISO() }
    case 'month':
      return { from: startOfMonthOffset(0), to: todayISO() }
    case 'custom':
      return { from: customFrom || null, to: customTo || null }
  }
}

/** Whether a custom window's start is on or before its end. */
export function isDateSpanValid(
  from: string | null,
  to: string | null,
): boolean {
  return !from || !to || from <= to
}

/** Whether an ISO date or date-time falls inside an inclusive span. */
export function isDateInSpan(date: string, span: DateSpan): boolean {
  const day = date.slice(0, 10)
  if (span.from !== null && day < span.from) {
    return false
  }
  if (span.to !== null && day > span.to) {
    return false
  }
  return true
}

/** Filter any dated records to an inclusive span. */
export function filterByDateSpan<T>(
  items: T[],
  dateOf: (item: T) => string,
  span: DateSpan,
): T[] {
  return items.filter((item) => isDateInSpan(dateOf(item), span))
}

/** The earliest inclusive date for a preset, or null for all time. */
export function timeRangeStart(range: TimeRange): string | null {
  return timeRangeSpan(range).from
}

export function filterFillUpsByRange<T extends { filled_at: string }>(
  fillUps: T[],
  range: TimeRange,
): T[] {
  return filterByDateSpan(fillUps, (fillUp) => fillUp.filled_at, timeRangeSpan(range))
}

export function filterMaintenanceByRange<T extends { performed_at: string }>(
  records: T[],
  range: TimeRange,
): T[] {
  return filterByDateSpan(
    records,
    (record) => record.performed_at,
    timeRangeSpan(range),
  )
}
