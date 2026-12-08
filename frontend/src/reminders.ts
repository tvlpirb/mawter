import type { FillUp } from './api/fill-ups'
import type { MaintenanceRecord } from './api/maintenance'
import type { MaintenanceReminder } from './api/reminders'
import type { Vehicle } from './api/vehicles'
import { todayISO } from './dates'

export const DUE_SOON_DAYS = 14
export const DUE_SOON_KM = 500

export type ReminderStatus =
  | 'overdue'
  | 'due_soon'
  | 'upcoming'
  | 'not_started'
  | 'completed'

export type ReminderDue = {
  reminder: MaintenanceReminder
  status: ReminderStatus
  /** ISO date the reminder is due, when a date interval is set. */
  dueDate: string | null
  /** Odometer the reminder is due, when a km interval has a base. */
  dueOdometerKm: number | null
  /** Days until due; negative when overdue. */
  daysRemaining: number | null
  /** Kilometres until due; negative when overdue. */
  kmRemaining: number | null
  /** True when a matching service record supplied the base. */
  fromService: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000

function parseDate(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

export function addDays(value: string, days: number): string {
  const date = new Date(parseDate(value).getTime() + days * DAY_MS)
  return date.toISOString().slice(0, 10)
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (parseDate(to).getTime() - parseDate(from).getTime()) / DAY_MS,
  )
}

/** The vehicle's best-known odometer: latest fill-up, maintenance, or start. */
export function currentOdometerKm(
  vehicle: Vehicle,
  fillUps: FillUp[],
  records: MaintenanceRecord[],
): number | null {
  const values = [
    vehicle.starting_odometer_km,
    ...fillUps.map((fillUp) => fillUp.odometer_km),
    ...records.map((record) => record.odometer_km),
  ].filter((value): value is number => value !== null)
  return values.length > 0 ? Math.max(...values) : null
}

function latestMatchingRecord(
  reminder: MaintenanceReminder,
  records: MaintenanceRecord[],
): MaintenanceRecord | null {
  const matches = records
    .filter((record) => record.service_type === reminder.service_type)
    .sort((a, b) =>
      a.performed_at === b.performed_at
        ? a.odometer_km - b.odometer_km
        : a.performed_at < b.performed_at
          ? -1
          : 1,
    )
  return matches[matches.length - 1] ?? null
}

/** Derive a reminder's due state (ADR 0013). */
export function describeReminder(
  reminder: MaintenanceReminder,
  records: MaintenanceRecord[],
  fillUps: FillUp[],
  vehicle: Vehicle,
  today: string = todayISO(),
): ReminderDue {
  // A specific due date is a one-off deadline; a matching service logged
  // after the reminder was created completes it.
  if (reminder.due_on !== null) {
    const created = reminder.created_at.slice(0, 10)
    const completed = records.some(
      (record) =>
        record.service_type === reminder.service_type &&
        record.performed_at >= created,
    )
    const daysRemaining = daysBetween(today, reminder.due_on)
    let status: ReminderStatus
    if (completed) {
      status = 'completed'
    } else if (daysRemaining < 0) {
      status = 'overdue'
    } else if (daysRemaining <= DUE_SOON_DAYS) {
      status = 'due_soon'
    } else {
      status = 'upcoming'
    }
    return {
      reminder,
      status,
      dueDate: reminder.due_on,
      dueOdometerKm: null,
      daysRemaining,
      kmRemaining: null,
      fromService: completed,
    }
  }

  const record = latestMatchingRecord(reminder, records)
  const baseDate = record ? record.performed_at : reminder.baseline_at
  const baseKm = record ? record.odometer_km : reminder.baseline_odometer_km

  const dueDate =
    reminder.interval_days !== null ? addDays(baseDate, reminder.interval_days) : null
  const dueOdometerKm =
    reminder.interval_km !== null && baseKm !== null
      ? baseKm + reminder.interval_km
      : null

  const current = currentOdometerKm(vehicle, fillUps, records)
  const daysRemaining = dueDate === null ? null : daysBetween(today, dueDate)
  const kmRemaining =
    dueOdometerKm === null || current === null ? null : dueOdometerKm - current

  let status: ReminderStatus
  if (
    (daysRemaining !== null && daysRemaining < 0) ||
    (kmRemaining !== null && kmRemaining <= 0)
  ) {
    status = 'overdue'
  } else if (
    (daysRemaining !== null && daysRemaining <= DUE_SOON_DAYS) ||
    (kmRemaining !== null && kmRemaining <= DUE_SOON_KM)
  ) {
    status = 'due_soon'
  } else if (daysRemaining !== null || kmRemaining !== null) {
    status = 'upcoming'
  } else {
    status = 'not_started'
  }

  return {
    reminder,
    status,
    dueDate,
    dueOdometerKm,
    daysRemaining,
    kmRemaining,
    fromService: record !== null,
  }
}

const SEVERITY: Record<ReminderStatus, number> = {
  overdue: 3,
  due_soon: 2,
  upcoming: 1,
  not_started: 0,
  completed: -1,
}

/** The most severe status among reminders, ignoring healthy ones. */
export function worstStatus(
  dues: ReminderDue[],
): ReminderStatus | null {
  let worst: ReminderStatus | null = null
  for (const due of dues) {
    if (worst === null || SEVERITY[due.status] > SEVERITY[worst]) {
      worst = due.status
    }
  }
  if (worst === 'overdue' || worst === 'due_soon') {
    return worst
  }
  return null
}

/** The most urgent reminder: overdue first, then soonest due. */
export function mostUrgent(dues: ReminderDue[]): ReminderDue | null {
  const urgent = dues.filter(
    (due) => due.status === 'overdue' || due.status === 'due_soon',
  )
  if (urgent.length === 0) {
    return null
  }
  return [...urgent].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'overdue' ? -1 : 1
    }
    const aDays = a.daysRemaining ?? Number.POSITIVE_INFINITY
    const bDays = b.daysRemaining ?? Number.POSITIVE_INFINITY
    return aDays - bDays
  })[0]
}
