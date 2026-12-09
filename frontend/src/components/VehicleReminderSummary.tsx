import { Link } from 'react-router-dom'

import {
  useFillUps,
  useMaintenance,
  useReminders,
} from '../api/queries'
import type { Vehicle } from '../api/vehicles'
import { formatDateOnly } from '../dates'
import { nextServiceText } from '../maintenance-schedule'
import { maintenanceTypeLabel } from '../maintenance-types'
import {
  buildReminderRows,
  countReminders,
  nextReminderRow,
  reminderSummaryText,
} from '../reminder-view'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

/** A compact reminder health bar for the vehicle screen. */
export function VehicleReminderSummary({ vehicle }: { vehicle: Vehicle }) {
  const { units } = useUnits()
  const remindersQuery = useReminders(vehicle.id)
  const recordsQuery = useMaintenance(vehicle.id)
  const fillUpsQuery = useFillUps(vehicle.id)

  if (remindersQuery.isPending || recordsQuery.isPending || fillUpsQuery.isPending) {
    return null
  }
  if (remindersQuery.isError || recordsQuery.isError || fillUpsQuery.isError) {
    return null
  }

  const rows = buildReminderRows([
    {
      vehicle,
      reminders: remindersQuery.data ?? [],
      maintenance: recordsQuery.data ?? [],
      fillUps: fillUpsQuery.data ?? [],
    },
  ])
  const summary = reminderSummaryText(countReminders(rows))
  const next = nextReminderRow(rows)
  if (!summary) {
    return null
  }

  return (
    <Link
      className="vehicle-reminder-summary"
      to={`/reminders?vehicle=${vehicle.id}`}
      viewTransition
    >
      <span className="vehicle-reminder-summary__counts">{summary}</span>
      {next ? (
        <span className="vehicle-reminder-summary__next">
          Next: {maintenanceTypeLabel(next.row.serviceType)} ·{' '}
          {nextServiceText(
            next.row,
            formatDateOnly,
            (km) => formatOdometer(km, units),
          )}
        </span>
      ) : null}
    </Link>
  )
}
