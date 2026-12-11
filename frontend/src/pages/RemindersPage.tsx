import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFleetData } from '../api/queries'
import { BackLink } from '../components/BackLink'
import { ErrorState, LoadingState } from '../components/PageState'
import { ReminderCard } from '../components/ReminderCard'
import { formatDateOnly } from '../dates'
import { maintenanceTypeLabel } from '../maintenance-types'
import {
  buildReminderRows,
  countReminders,
  groupReminderRows,
  nextReminderRow,
  reminderDateCountdown,
  reminderDistanceCountdown,
  reminderSummaryText,
} from '../reminder-view'
import { nextServiceText } from '../maintenance-schedule'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

/** Every configured reminder across the fleet, grouped by urgency. */
export function RemindersPage() {
  const { units } = useUnits()
  const [searchParams, setSearchParams] = useSearchParams()
  const fleet = useFleetData('active')

  const requestedVehicle = searchParams.get('vehicle')
  const vehicle =
    fleet.entries.find((entry) => entry.vehicle.id === requestedVehicle)?.vehicle ??
    null
  const rows = useMemo(
    () =>
      buildReminderRows(
        vehicle
          ? fleet.entries.filter((entry) => entry.vehicle.id === vehicle.id)
          : fleet.entries,
      ),
    [fleet.entries, vehicle],
  )
  const counts = countReminders(rows)
  const groups = groupReminderRows(rows)
  const next = nextReminderRow(rows)
  const summary = reminderSummaryText(counts)

  const selectVehicle = (id: string) => {
    const params = new URLSearchParams(searchParams)
    if (id) {
      params.set('vehicle', id)
    } else {
      params.delete('vehicle')
    }
    setSearchParams(params, { replace: true })
  }

  if (fleet.pending) {
    return <LoadingState label="Loading reminders…" />
  }

  if (fleet.error) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/">← Back</BackLink>
        </p>
        <ErrorState message={errorMessage(fleet.error)} />
      </section>
    )
  }

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to="/">← Back</BackLink>
      </p>

      <header className="page-header" data-walkthrough="reminders-header">
        <div>
          <p className="eyebrow">Maintenance</p>
          <h1>Reminders</h1>
          <p className="subtitle">
            {summary ?? 'Upcoming maintenance across your vehicles'}
          </p>
        </div>
        {vehicle ? (
          <Link
            className="button button--primary button--sm"
            to={`/vehicles/${vehicle.id}/reminders/new`}
            viewTransition
          >
            Add reminder
          </Link>
        ) : null}
      </header>

      <div className="reminders-overview">
        <label className="reminders-filter" htmlFor="reminders-vehicle">
          Vehicle
          <select
            id="reminders-vehicle"
            value={vehicle?.id ?? ''}
            onChange={(event) => selectVehicle(event.target.value)}
          >
            <option value="">All vehicles</option>
            {fleet.entries.map((entry) => (
              <option key={entry.vehicle.id} value={entry.vehicle.id}>
                {entry.vehicle.name}
              </option>
            ))}
          </select>
        </label>

        <div className="reminders-counts" aria-label="Reminder summary">
          <span className="reminders-count reminders-count--overdue">
            <strong>{counts.overdue}</strong> overdue
          </span>
          <span className="reminders-count reminders-count--soon">
            <strong>{counts.dueSoon}</strong> due soon
          </span>
          <span className="reminders-count">
            <strong>{counts.upcoming}</strong> upcoming
          </span>
          {counts.notStarted > 0 ? (
            <span className="reminders-count">
              <strong>{counts.notStarted}</strong> not started
            </span>
          ) : null}
        </div>
      </div>

      {next ? (
        <Link
          className="reminders-next"
          to={`/vehicles/${next.vehicle.id}?log=maintenance&service=${encodeURIComponent(next.row.serviceType)}`}
          viewTransition
        >
          <span>
            <strong>Next:</strong> {maintenanceTypeLabel(next.row.serviceType)}
            {next.vehicle ? ` · ${next.vehicle.name}` : ''}
          </span>
          <span>
            {nextServiceText(
              next.row,
              formatDateOnly,
              (km) => formatOdometer(km, units),
            )}
            {next.row.due?.daysRemaining !== null &&
            next.row.due?.daysRemaining !== undefined
              ? ` · ${reminderDateCountdown(next.row.due.daysRemaining)}`
              : ''}
            {next.row.due?.kmRemaining !== null &&
            next.row.due?.kmRemaining !== undefined
              ? ` · ${reminderDistanceCountdown(
                  next.row.due.kmRemaining,
                  (km) => formatOdometer(km, units),
                )}`
              : ''}
          </span>
        </Link>
      ) : null}

      {rows.length === 0 ? (
        <div className="empty-state">
          <h2>No reminders yet</h2>
          <p>
            Add a reminder from a vehicle’s Maintenance tab to start tracking
            what is due next.
          </p>
          <Link className="button button--primary" to="/vehicles" viewTransition>
            Go to vehicles
          </Link>
        </div>
      ) : (
        groups.map((group) => (
          <section className="reminder-group" key={group.status}>
            <h2 className="reminder-group__title">
              {group.label}
              <span>{group.rows.length}</span>
            </h2>
            <div className="reminder-group__list">
              {group.rows.map((entry) => (
                <ReminderCard
                  key={`${entry.vehicle.id}-${entry.row.serviceType}`}
                  entry={entry}
                  showVehicle={!vehicle}
                  actions={
                    <Link
                      to={`/vehicles/${entry.vehicle.id}/reminders/${entry.row.reminder!.id}/edit`}
                      viewTransition
                    >
                      Edit
                    </Link>
                  }
                />
              ))}
            </div>
          </section>
        ))
      )}
    </section>
  )
}
