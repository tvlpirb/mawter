import {
  rankReminderRows,
  type ReminderRowView,
} from './reminder-view'

export const NEXT_UP_LIMIT = 3

/** Home only shows work that needs attention soon, not the whole schedule. */
export const NEXT_UP_HORIZON_DAYS = 60
// Absolute rather than a percentage of the interval: 75% of a 40,000 km tire
// interval would surface work 10,000 km early.
export const NEXT_UP_HORIZON_KM = 1500

function isNextUpCandidate(
  entry: ReminderRowView,
  horizonDays: number,
  horizonKm: number,
): boolean {
  if (entry.row.status === 'overdue' || entry.row.status === 'due_soon') {
    return true
  }
  if (entry.row.status !== 'upcoming') {
    return false
  }
  const daysRemaining = entry.row.due?.daysRemaining
  if (
    daysRemaining !== null &&
    daysRemaining !== undefined &&
    daysRemaining <= horizonDays
  ) {
    return true
  }
  const kmRemaining = entry.row.due?.kmRemaining
  return (
    kmRemaining !== null &&
    kmRemaining !== undefined &&
    kmRemaining <= horizonKm
  )
}

/** Every reminder inside Home's near-term horizon, most urgent first. */
export function selectNextUpRows(
  rows: ReminderRowView[],
  horizonDays: number = NEXT_UP_HORIZON_DAYS,
  horizonKm: number = NEXT_UP_HORIZON_KM,
): ReminderRowView[] {
  return rankReminderRows(rows).filter((entry) =>
    isNextUpCandidate(entry, horizonDays, horizonKm),
  )
}

/**
 * Rank fleet reminders for the Home companion card. Only overdue, due-soon,
 * and upcoming work inside the 60-day or 1,500 km horizon is shown.
 */
export function buildNextUpRows(
  rows: ReminderRowView[],
  limit: number = NEXT_UP_LIMIT,
  horizonDays: number = NEXT_UP_HORIZON_DAYS,
  horizonKm: number = NEXT_UP_HORIZON_KM,
): ReminderRowView[] {
  return selectNextUpRows(rows, horizonDays, horizonKm).slice(0, limit)
}
