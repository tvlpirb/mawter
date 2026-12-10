import type { ReminderRowView } from './reminder-view'

export const NEXT_UP_LIMIT = 3

const STATUS_PRIORITY = [
  'overdue',
  'due_soon',
  'upcoming',
  'not_started',
] as const

function remainingScore(entry: ReminderRowView): number {
  return (
    entry.row.due?.daysRemaining ??
    entry.row.due?.kmRemaining ??
    Number.POSITIVE_INFINITY
  )
}

/**
 * Rank fleet reminders for the Home companion card. Completed rows are
 * excluded; the caller decides what to show when the result is empty.
 */
export function buildNextUpRows(
  rows: ReminderRowView[],
  limit: number = NEXT_UP_LIMIT,
): ReminderRowView[] {
  const ranked = STATUS_PRIORITY.flatMap((status) =>
    rows
      .filter((entry) => entry.row.status === status)
      .sort(
        (a, b) =>
          remainingScore(a) - remainingScore(b) ||
          a.row.serviceType.localeCompare(b.row.serviceType),
      ),
  )
  return ranked.slice(0, limit)
}
