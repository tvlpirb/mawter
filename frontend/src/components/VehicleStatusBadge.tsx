import { useFillUps, useMaintenance, useReminders } from '../api/queries'
import type { Vehicle } from '../api/vehicles'
import { todayISO } from '../dates'
import { describeReminder, worstStatus } from '../reminders'

/** A compact overdue/due-soon badge for a vehicle row. */
export function VehicleStatusBadge({ vehicle }: { vehicle: Vehicle }) {
  const remindersQuery = useReminders(vehicle.id)
  const recordsQuery = useMaintenance(vehicle.id)
  const fillUpsQuery = useFillUps(vehicle.id)

  if (
    vehicle.archived_at ||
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
  const status = worstStatus(dues)
  if (status === null) {
    return null
  }

  return (
    <span className={`badge badge--${status}`}>
      {status === 'overdue' ? 'Maintenance overdue' : 'Maintenance due'}
    </span>
  )
}
