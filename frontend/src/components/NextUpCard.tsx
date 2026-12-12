import { Link } from 'react-router-dom'

import { useFleetData } from '../api/queries'
import { formatDateOnly } from '../dates'
import { nextServiceText } from '../maintenance-schedule'
import { maintenanceTypeLabel } from '../maintenance-types'
import {
  NEXT_UP_HORIZON_DAYS,
  NEXT_UP_HORIZON_KM,
  NEXT_UP_LIMIT,
  selectNextUpRows,
} from '../next-up'
import {
  buildReminderRows,
  countReminders,
  reminderDateCountdown,
  reminderDistanceCountdown,
  reminderSummaryText,
} from '../reminder-view'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'
import { ServiceIcon } from './ServiceIcon'

type Props = {
  /** Used for the no-reminders setup link when a vehicle is selected. */
  selectedVehicleId?: string | null
}

/** A fleet-wide, action-oriented view of the most urgent service work. */
export function NextUpCard({ selectedVehicleId }: Props) {
  const { units } = useUnits()
  const fleet = useFleetData('active')

  if (fleet.pending || fleet.error || fleet.entries.length === 0) {
    return null
  }

  const rows = buildReminderRows(fleet.entries)
  const candidates = selectNextUpRows(rows)
  const counts = countReminders(candidates)
  const nextUp = candidates.slice(0, NEXT_UP_LIMIT)
  const fallbackVehicle =
    fleet.entries.find((entry) => entry.vehicle.id === selectedVehicleId)
      ?.vehicle ?? fleet.entries[0]?.vehicle

  if (rows.length === 0) {
    return (
      <section className="next-up next-up--empty" aria-labelledby="next-up-title">
        <div className="next-up__header">
          <div>
            <p className="eyebrow">Companion</p>
            <h2 id="next-up-title">Fleet next up</h2>
          </div>
          <Link
            className="button button--ghost button--sm"
            to="/service"
            viewTransition
          >
            All reminders
          </Link>
        </div>
        <p className="next-up__empty-copy">
          No service reminders yet. Set up a starter schedule so due dates show
          up here.
        </p>
        {fallbackVehicle ? (
          <Link
            className="button button--primary button--sm"
            to={`/vehicles/${fallbackVehicle.id}/templates`}
            viewTransition
          >
            Set up reminders
          </Link>
        ) : null}
      </section>
    )
  }

  const summary =
    reminderSummaryText(counts) ??
    `Nothing due in the next ${NEXT_UP_HORIZON_DAYS} days or ${NEXT_UP_HORIZON_KM.toLocaleString()} km`

  return (
    <section className="next-up" aria-labelledby="next-up-title">
      <div className="next-up__header">
        <div>
          <p className="eyebrow">Companion</p>
          <h2 id="next-up-title">Fleet next up</h2>
          <p className="next-up__summary">{summary ?? 'All caught up'}</p>
        </div>
        <Link
          className="button button--ghost button--sm"
          to="/service"
          viewTransition
        >
          All reminders
        </Link>
      </div>

      {nextUp.length > 0 ? (
        <ul className="next-up__list">
          {nextUp.map((entry) => {
            const label = maintenanceTypeLabel(entry.row.serviceType)
            const dueText = nextServiceText(
              entry.row,
              formatDateOnly,
              (km) => formatOdometer(km, units),
            )
            const remaining = [
              entry.row.due?.daysRemaining !== null &&
              entry.row.due?.daysRemaining !== undefined
                ? reminderDateCountdown(entry.row.due.daysRemaining)
                : null,
              entry.row.due?.kmRemaining !== null &&
              entry.row.due?.kmRemaining !== undefined
                ? reminderDistanceCountdown(entry.row.due.kmRemaining, (km) =>
                    formatOdometer(km, units),
                  )
                : null,
            ]
              .filter(Boolean)
              .join(' · ')

            return (
              <li
                className={`next-up__row next-up__row--${entry.row.status}`}
                key={`${entry.vehicle.id}-${entry.row.serviceType}`}
              >
                <ServiceIcon serviceType={entry.row.serviceType} />
                <div className="next-up__body">
                  <div className="next-up__title">
                    <Link
                      to={`/vehicles/${entry.vehicle.id}?log=maintenance&service=${encodeURIComponent(entry.row.serviceType)}`}
                      viewTransition
                    >
                      {label}
                    </Link>
                    {fleet.entries.length > 1 ? (
                      <span className="next-up__vehicle">
                        {entry.vehicle.name}
                      </span>
                    ) : null}
                  </div>
                  <p className="next-up__due">
                    {dueText}
                    {remaining ? ` · ${remaining}` : ''}
                  </p>
                </div>
                <Link
                  className="button button--primary button--sm"
                  to={`/vehicles/${entry.vehicle.id}/maintenance/new?service_type=${encodeURIComponent(entry.row.serviceType)}`}
                  viewTransition
                >
                  Log service
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="next-up__empty-copy">
          Later work stays on the Service page.
        </p>
      )}
    </section>
  )
}
