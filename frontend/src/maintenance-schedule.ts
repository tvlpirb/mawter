import type { FillUp } from './api/fill-ups'
import type { MaintenanceRecord } from './api/maintenance'
import type { MaintenanceReminder } from './api/reminders'
import type { Vehicle } from './api/vehicles'
import { todayISO } from './dates'
import {
  describeReminder,
  DUE_SOON_DAYS,
  DUE_SOON_KM,
  type ReminderDue,
  type ReminderStatus,
} from './reminders'
import { recordServiceTypes } from './maintenance-types'

export type ScheduleStatus = ReminderStatus | 'untracked'

export type ScheduleRow = {
  serviceType: string
  lastRecord: MaintenanceRecord | null
  reminder: MaintenanceReminder | null
  due: ReminderDue | null
  status: ScheduleStatus
}

const STATUS_ORDER: Record<ScheduleStatus, number> = {
  overdue: 0,
  due_soon: 1,
  upcoming: 2,
  not_started: 3,
  untracked: 4,
  completed: 5,
}

function latestRecord(
  serviceType: string,
  records: MaintenanceRecord[],
): MaintenanceRecord | null {
  const matches = records
    .filter((record) =>
      recordServiceTypes(record).includes(serviceType),
    )
    .sort((a, b) =>
      a.performed_at === b.performed_at
        ? a.odometer_km - b.odometer_km
        : a.performed_at < b.performed_at
          ? -1
          : 1,
    )
  return matches[matches.length - 1] ?? null
}

/**
 * Merge maintenance records and reminders into one row per service type,
 * showing the last service and the next due state.
 */
export function buildMaintenanceSchedule(
  records: MaintenanceRecord[],
  reminders: MaintenanceReminder[],
  fillUps: FillUp[],
  vehicle: Vehicle,
  today: string = todayISO(),
): ScheduleRow[] {
  const types = new Set<string>()
  for (const record of records) {
    for (const type of recordServiceTypes(record)) {
      types.add(type)
    }
  }
  for (const reminder of reminders) {
    types.add(reminder.service_type)
  }

  const reminderByType = new Map(
    reminders.map((reminder) => [reminder.service_type, reminder]),
  )

  return Array.from(types)
    .map((serviceType) => {
      const reminder = reminderByType.get(serviceType) ?? null
      const due = reminder
        ? describeReminder(reminder, records, fillUps, vehicle, today)
        : null
      return {
        serviceType,
        lastRecord: latestRecord(serviceType, records),
        reminder,
        due,
        status: due?.status ?? 'untracked',
      } satisfies ScheduleRow
    })
    .sort((a, b) => {
      if (a.status !== b.status) {
        return STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
      }
      const aDays = a.due?.daysRemaining ?? Number.POSITIVE_INFINITY
      const bDays = b.due?.daysRemaining ?? Number.POSITIVE_INFINITY
      if (aDays !== bDays) {
        return aDays - bDays
      }
      return a.serviceType.localeCompare(b.serviceType)
    })
}

/** Rows worth surfacing on the dashboard: due, overdue, or upcoming. */
export function urgentScheduleRows(rows: ScheduleRow[]): ScheduleRow[] {
  return rows.filter(
    (row) =>
      row.status === 'overdue' ||
      row.status === 'due_soon' ||
      row.status === 'upcoming',
  )
}

/** A short “next service” hint for a row, in display units. */
export function nextServiceText(
  row: ScheduleRow,
  formatDate: (value: string) => string,
  formatDistance: (km: number) => string,
): string {
  if (row.due === null) {
    return 'No reminder'
  }
  if (row.status === 'completed') {
    return 'Completed'
  }
  const parts: string[] = []
  if (row.due.dueDate !== null) {
    parts.push(formatDate(row.due.dueDate))
  }
  if (row.due.dueOdometerKm !== null) {
    parts.push(formatDistance(row.due.dueOdometerKm))
  }
  return parts.length > 0 ? parts.join(' · ') : 'No reminder'
}

export { DUE_SOON_DAYS, DUE_SOON_KM }
