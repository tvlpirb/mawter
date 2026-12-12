import {
  rankReminderRows,
  type ReminderRowView,
} from './reminder-view'

export const NEXT_UP_LIMIT = 3

/** Home only shows work that needs attention soon, not the whole schedule. */
export const NEXT_UP_HORIZON_DAYS = 60

function isNextUpCandidate(
  entry: ReminderRowView,
  horizonDays: number,
): boolean {
  if (entry.row.status === 'overdue' || entry.row.status === 'due_soon') {
    return true
  }
  if (entry.row.status !== 'upcoming') {
    return false
  }
  const daysRemaining = entry.row.due?.daysRemaining
  if (daysRemaining === null || daysRemaining === undefined) {
    return false
  }
  return daysRemaining <= horizonDays
}

/** Every reminder inside Home's near-term horizon, most urgent first. */
export function selectNextUpRows(
  rows: ReminderRowView[],
  horizonDays: number = NEXT_UP_HORIZON_DAYS,
): ReminderRowView[] {
  return rankReminderRows(rows).filter((entry) =>
    isNextUpCandidate(entry, horizonDays),
  )
}

/**
 * Rank fleet reminders for the Home companion card. Only overdue, due-soon,
 * and upcoming work inside the 60-day horizon is shown.
 */
export function buildNextUpRows(
  rows: ReminderRowView[],
  limit: number = NEXT_UP_LIMIT,
  horizonDays: number = NEXT_UP_HORIZON_DAYS,
): ReminderRowView[] {
  return selectNextUpRows(rows, horizonDays).slice(0, limit)
}
