import { useState } from 'react'
import { Link } from 'react-router-dom'

import { errorMessage } from '../api/client'
import {
  useDeleteReminder,
  useFillUps,
  useMaintenance,
  useReminders,
} from '../api/queries'
import type { MaintenanceReminder } from '../api/reminders'
import type { Vehicle } from '../api/vehicles'
import { ConfirmDialog } from './ConfirmDialog'
import { ErrorState, LoadingState } from './PageState'
import { formatDateOnly, todayISO } from '../dates'
import { maintenanceTypeLabel } from '../maintenance-types'
import {
  describeReminder,
  DUE_SOON_DAYS,
  DUE_SOON_KM,
  type ReminderDue,
  type ReminderStatus,
} from '../reminders'
import { formatOdometer, type UnitSystem } from '../units'
import { useUnits } from '../units-context'

type Props = {
  vehicle: Vehicle
}

const STATUS_LABEL: Record<ReminderStatus, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  upcoming: 'Upcoming',
  not_started: 'Not started',
  completed: 'Completed',
}

const SEVERITY: Record<ReminderStatus, number> = {
  overdue: 3,
  due_soon: 2,
  upcoming: 1,
  not_started: 0,
  completed: -1,
}

function intervalLabel(reminder: MaintenanceReminder, units: UnitSystem): string {
  if (reminder.due_on !== null) {
    return `Due ${formatDateOnly(reminder.due_on)}`
  }
  const parts: string[] = []
  if (reminder.interval_days !== null) {
    parts.push(`every ${reminder.interval_days} days`)
  }
  if (reminder.interval_km !== null) {
    parts.push(
      `every ${formatOdometer(reminder.interval_km, units)}`,
    )
  }
  return parts.join(' · ')
}

function dueLabel(due: ReminderDue, units: UnitSystem): string {
  if (due.status === 'completed') {
    return 'Completed — service logged.'
  }
  if (due.dueDate === null && due.dueOdometerKm === null) {
    return 'Log a service to start the clock.'
  }
  const parts: string[] = []
  if (due.dueDate !== null && due.daysRemaining !== null) {
    if (due.daysRemaining < 0) {
      parts.push(`Overdue by ${-due.daysRemaining} day${due.daysRemaining === -1 ? '' : 's'}`)
    } else if (due.daysRemaining <= DUE_SOON_DAYS) {
      parts.push(`Due in ${due.daysRemaining} day${due.daysRemaining === 1 ? '' : 's'}`)
    } else {
      parts.push(`Due ${formatDateOnly(due.dueDate)}`)
    }
  }
  if (due.dueOdometerKm !== null && due.kmRemaining !== null) {
    if (due.kmRemaining <= 0) {
      parts.push(`${formatOdometer(-due.kmRemaining, units)} overdue`)
    } else if (due.kmRemaining <= DUE_SOON_KM) {
      parts.push(`in ${formatOdometer(due.kmRemaining, units)}`)
    } else {
      parts.push(`at ${formatOdometer(due.dueOdometerKm, units)}`)
    }
  }
  return parts.join(' · ')
}

/** Reminders for a vehicle, with derived due state and management actions. */
export function ReminderList({ vehicle }: Props) {
  const { units } = useUnits()
  const today = todayISO()
  const remindersQuery = useReminders(vehicle.id)
  const recordsQuery = useMaintenance(vehicle.id)
  const fillUpsQuery = useFillUps(vehicle.id)
  const deleteMutation = useDeleteReminder(vehicle.id)
  const [pendingDelete, setPendingDelete] = useState<MaintenanceReminder | null>(null)

  const records = recordsQuery.data ?? []
  const fillUps = fillUpsQuery.data ?? []
  const reminders = remindersQuery.data ?? []

  const dues = reminders
    .map((reminder) => describeReminder(reminder, records, fillUps, vehicle, today))
    .sort((a, b) => {
      if (a.status !== b.status) {
        return SEVERITY[b.status] - SEVERITY[a.status]
      }
      return (a.daysRemaining ?? Number.POSITIVE_INFINITY) -
        (b.daysRemaining ?? Number.POSITIVE_INFINITY)
    })

  const confirmDelete = () => {
    if (!pendingDelete) {
      return
    }
    deleteMutation.mutate(pendingDelete.id, {
      onSuccess: () => setPendingDelete(null),
    })
  }

  const ready =
    !remindersQuery.isPending &&
    !recordsQuery.isPending &&
    !fillUpsQuery.isPending

  return (
    <section className="reminders">
      <div className="reminders__header">
        <h2>Reminders</h2>
        {!vehicle.archived_at ? (
          <Link
            className="button button--ghost"
            to={`/vehicles/${vehicle.id}/reminders/new`}
            viewTransition
          >
            Add reminder
          </Link>
        ) : null}
      </div>

      {deleteMutation.error ? (
        <div className="alert" role="alert">
          {errorMessage(deleteMutation.error)}
        </div>
      ) : null}

      {!ready ? <LoadingState label="Loading reminders…" /> : null}

      {remindersQuery.isError ? (
        <ErrorState
          message={errorMessage(remindersQuery.error)}
          onRetry={() => void remindersQuery.refetch()}
        />
      ) : null}

      {ready && dues.length === 0 ? (
        <p className="muted">
          No reminders yet. Add one to track what is due by date or distance.
        </p>
      ) : null}

      {ready && dues.length > 0 ? (
        <ul className="reminder-list">
          {dues.map((due) => (
            <li className="reminder-row" key={due.reminder.id}>
              <span className="reminder-row__type">
                {maintenanceTypeLabel(due.reminder.service_type)}
              </span>
              <span
                className={`reminder-badge reminder-badge--${due.status}`}
              >
                {STATUS_LABEL[due.status]}
              </span>
              <span className="reminder-row__meta">
                {intervalLabel(due.reminder, units)}
              </span>
              <span className="reminder-row__due">
                {dueLabel(due, units)}
              </span>
              {!vehicle.archived_at ? (
                <span className="reminder-row__actions">
                  <Link
                    to={`/vehicles/${vehicle.id}/reminders/${due.reminder.id}/edit`}
                    viewTransition
                  >
                    Edit
                  </Link>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(due.reminder)}
                  >
                    Delete
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this reminder?"
        message="The service stays in the history; only the reminder is removed."
        confirmLabel="Delete"
        busy={deleteMutation.isPending}
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  )
}
