import { Link } from 'react-router-dom'

import { useFillUps, useMaintenance, useReminders } from '../api/queries'
import type { Vehicle } from '../api/vehicles'
import { todayISO } from '../dates'
import { maintenanceTypeLabel } from '../maintenance-types'
import {
  describeReminder,
  DUE_SOON_DAYS,
  DUE_SOON_KM,
  mostUrgent,
} from '../reminders'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

/** The most urgent maintenance reminder for the dashboard. */
export function MaintenanceNudge({ vehicle }: { vehicle: Vehicle }) {
  const { units } = useUnits()
  const remindersQuery = useReminders(vehicle.id)
  const recordsQuery = useMaintenance(vehicle.id)
  const fillUpsQuery = useFillUps(vehicle.id)

  if (
    remindersQuery.isPending ||
    recordsQuery.isPending ||
    fillUpsQuery.isPending
  ) {
    return null
  }

  const dues = (remindersQuery.data ?? []).map((reminder) =>
    describeReminder(
      reminder,
      recordsQuery.data ?? [],
      fillUpsQuery.data ?? [],
      vehicle,
      todayISO(),
    ),
  )
  const urgent = mostUrgent(dues)
  if (urgent === null) {
    return null
  }

  const details: string[] = []
  if (urgent.daysRemaining !== null && urgent.daysRemaining < 0) {
    details.push(`Overdue by ${-urgent.daysRemaining} days`)
  } else if (urgent.daysRemaining !== null && urgent.daysRemaining <= DUE_SOON_DAYS) {
    details.push(
      `Due in ${urgent.daysRemaining} day${urgent.daysRemaining === 1 ? '' : 's'}`,
    )
  }
  if (urgent.kmRemaining !== null && urgent.kmRemaining <= 0) {
    details.push(`${formatOdometer(-urgent.kmRemaining, units)} over`)
  } else if (urgent.kmRemaining !== null && urgent.kmRemaining <= DUE_SOON_KM) {
    details.push(`in ${formatOdometer(urgent.kmRemaining, units)}`)
  }

  return (
    <Link
      className={`maintenance-nudge maintenance-nudge--${urgent.status}`}
      to={`/vehicles/${vehicle.id}`}
      viewTransition
    >
      <span className="maintenance-nudge__text">
        <strong>
          {maintenanceTypeLabel(urgent.reminder.service_type)}{' '}
          {urgent.status === 'overdue' ? 'overdue' : 'due soon'}
        </strong>
        <span>{details.join(' · ')}</span>
      </span>
      <span className="maintenance-nudge__action">View</span>
    </Link>
  )
}
