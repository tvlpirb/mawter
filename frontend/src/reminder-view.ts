import type { FillUp } from './api/fill-ups'
import type { MaintenanceRecord } from './api/maintenance'
import type { MaintenanceReminder } from './api/reminders'
import type { Vehicle } from './api/vehicles'
import { buildMaintenanceSchedule, type ScheduleRow } from './maintenance-schedule'
import {
  latestOdometerReading,
  type OdometerReading,
  type ReminderStatus,
} from './reminders'

export type ReminderFleetEntry = {
  vehicle: Vehicle
  fillUps: FillUp[]
  maintenance: MaintenanceRecord[]
  reminders: MaintenanceReminder[]
}

export type ReminderRowView = {
  vehicle: Vehicle
  row: ScheduleRow
  reading: OdometerReading | null
}

export type ReminderCounts = {
  overdue: number
  dueSoon: number
  upcoming: number
  notStarted: number
  completed: number
  total: number
}

export const REMINDER_STATUS_LABEL: Record<ReminderStatus, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  upcoming: 'Upcoming',
  not_started: 'Not started',
  completed: 'Completed',
}

export const REMINDER_GROUPS: Array<{
  status: ReminderStatus
  label: string
}> = [
  { status: 'overdue', label: 'Overdue' },
  { status: 'due_soon', label: 'Due soon' },
  { status: 'upcoming', label: 'Upcoming' },
  { status: 'not_started', label: 'Not started' },
  { status: 'completed', label: 'Completed' },
]

/** Flatten every configured reminder across the fleet. */
export function buildReminderRows(
  entries: ReminderFleetEntry[],
  today?: string,
): ReminderRowView[] {
  return entries.flatMap((entry) => {
    const rows = buildMaintenanceSchedule(
      entry.maintenance,
      entry.reminders,
      entry.fillUps,
      entry.vehicle,
      today,
    )
    const reading = latestOdometerReading(
      entry.vehicle,
      entry.fillUps,
      entry.maintenance,
    )
    return rows
      .filter((row) => row.reminder !== null)
      .map((row) => ({ vehicle: entry.vehicle, row, reading }))
  })
}

export function groupReminderRows(
  rows: ReminderRowView[],
): Array<{ status: ReminderStatus; label: string; rows: ReminderRowView[] }> {
  return REMINDER_GROUPS.map((group) => ({
    ...group,
    rows: rows.filter((entry) => entry.row.status === group.status),
  })).filter((group) => group.rows.length > 0)
}

export function countReminders(rows: ReminderRowView[]): ReminderCounts {
  return rows.reduce<ReminderCounts>(
    (counts, entry) => {
      counts.total += 1
      switch (entry.row.status) {
        case 'overdue':
          counts.overdue += 1
          break
        case 'due_soon':
          counts.dueSoon += 1
          break
        case 'upcoming':
          counts.upcoming += 1
          break
        case 'not_started':
          counts.notStarted += 1
          break
        case 'completed':
          counts.completed += 1
          break
      }
      return counts
    },
    {
      overdue: 0,
      dueSoon: 0,
      upcoming: 0,
      notStarted: 0,
      completed: 0,
      total: 0,
    },
  )
}

/** A concise health summary for a vehicle or the fleet. */
export function reminderSummaryText(counts: ReminderCounts): string | null {
  const parts: string[] = []
  if (counts.overdue > 0) {
    parts.push(`${counts.overdue} overdue`)
  }
  if (counts.dueSoon > 0) {
    parts.push(`${counts.dueSoon} due soon`)
  }
  if (parts.length > 0) {
    return parts.join(' · ')
  }
  if (counts.upcoming > 0) {
    return `${counts.upcoming} upcoming`
  }
  if (counts.notStarted > 0) {
    return `${counts.notStarted} not started`
  }
  return counts.total > 0 ? 'All reminders up to date' : null
}

const STATUS_RANK: Record<ReminderStatus | 'untracked', number> = {
  overdue: 0,
  due_soon: 1,
  upcoming: 2,
  not_started: 3,
  completed: 4,
  untracked: 5,
}

function remainingScore(entry: ReminderRowView): number {
  return (
    entry.row.due?.daysRemaining ??
    entry.row.due?.kmRemaining ??
    Number.POSITIVE_INFINITY
  )
}

/** Rank fleet reminders by urgency, then by the nearest remaining trigger. */
export function rankReminderRows(rows: ReminderRowView[]): ReminderRowView[] {
  return [...rows].sort(
    (a, b) =>
      STATUS_RANK[a.row.status] - STATUS_RANK[b.row.status] ||
      remainingScore(a) - remainingScore(b) ||
      a.vehicle.name.localeCompare(b.vehicle.name) ||
      a.row.serviceType.localeCompare(b.row.serviceType),
  )
}

export function nextReminderRow(
  rows: ReminderRowView[],
): ReminderRowView | null {
  return (
    rankReminderRows(rows).find(
      (entry) =>
        entry.row.status === 'overdue' ||
        entry.row.status === 'due_soon' ||
        entry.row.status === 'upcoming',
    ) ?? null
  )
}

export function reminderDateCountdown(daysRemaining: number | null): string | null {
  if (daysRemaining === null) {
    return null
  }
  if (daysRemaining === 0) {
    return 'Due today'
  }
  if (daysRemaining < 0) {
    return `${Math.abs(daysRemaining)} day${Math.abs(daysRemaining) === 1 ? '' : 's'} overdue`
  }
  return `in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`
}

export function reminderDistanceCountdown(
  kmRemaining: number | null,
  formatDistance: (km: number) => string,
): string | null {
  if (kmRemaining === null) {
    return null
  }
  if (Math.round(kmRemaining) === 0) {
    return 'Due now'
  }
  if (kmRemaining < 0) {
    return `${formatDistance(Math.abs(kmRemaining))} overdue`
  }
  return `in ${formatDistance(kmRemaining)}`
}

export function reminderSourceText(
  row: ScheduleRow,
  formatDate: (value: string) => string,
): string | null {
  if (!row.reminder) {
    return null
  }
  if (row.due?.fromService && row.lastRecord) {
    return `Since last service on ${formatDate(row.lastRecord.performed_at)}`
  }
  return `From baseline on ${formatDate(row.reminder.baseline_at)}`
}

export function odometerReadingText(
  reading: OdometerReading | null,
  formatDistance: (km: number) => string,
  formatDate: (value: string) => string,
): string | null {
  if (!reading) {
    return null
  }
  return reading.at
    ? `Odometer ${formatDistance(reading.km)} · ${formatDate(reading.at)}`
    : `Odometer ${formatDistance(reading.km)} · starting reading`
}
