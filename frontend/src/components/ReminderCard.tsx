import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { formatDateOnly } from '../dates'
import { maintenanceTypeLabel } from '../maintenance-types'
import {
  reminderDateCountdown,
  reminderDistanceCountdown,
  reminderSourceText,
  REMINDER_STATUS_LABEL,
  type ReminderRowView,
} from '../reminder-view'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'
import { ServiceIcon } from './ServiceIcon'

type Props = {
  entry: ReminderRowView
  showVehicle?: boolean
  actions?: ReactNode
}

/** A reminder with the evidence behind its due state. */
export function ReminderCard({ entry, showVehicle = false, actions }: Props) {
  const { units } = useUnits()
  const { vehicle, row, reading } = entry
  const label = maintenanceTypeLabel(row.serviceType)
  const due = row.due
  const distance = (km: number) => formatOdometer(km, units)
  const dateCountdown = reminderDateCountdown(due?.daysRemaining ?? null)
  const distanceCountdown = reminderDistanceCountdown(
    due?.kmRemaining ?? null,
    distance,
  )
  const source = reminderSourceText(row, formatDateOnly)
  const readingText = reading
    ? `Odometer ${distance(reading.km)}${
        reading.at ? ` · ${formatDateOnly(reading.at)}` : ' · starting reading'
      }`
    : null

  return (
    <article className={`reminder-card reminder-card--${row.status}`}>
      <header className="reminder-card__head">
        <ServiceIcon serviceType={row.serviceType} />
        <div className="reminder-card__title">
          <span className="reminder-card__service">
            <Link
              to={`/vehicles/${vehicle.id}/maintenance/service/${encodeURIComponent(row.serviceType)}`}
              viewTransition
            >
              {label}
            </Link>
          </span>
          {showVehicle ? (
            <Link
              className="reminder-card__vehicle"
              to={`/vehicles/${vehicle.id}?log=maintenance&service=${encodeURIComponent(row.serviceType)}`}
              viewTransition
            >
              {vehicle.name}
            </Link>
          ) : null}
        </div>
        <span className={`reminder-badge reminder-badge--${row.status}`}>
          {row.status === 'untracked' ? 'No reminder' : REMINDER_STATUS_LABEL[row.status]}
        </span>
        {actions ? <span className="reminder-card__actions">{actions}</span> : null}
      </header>

      <dl className="reminder-card__facts">
        <div>
          <dt>Last service</dt>
          <dd>
            {row.lastRecord
              ? `${formatDateOnly(row.lastRecord.performed_at)} · ${distance(
                  row.lastRecord.odometer_km,
                )}`
              : 'Never logged'}
          </dd>
        </div>
        <div>
          <dt>Next due</dt>
          <dd>
            {due?.dueDate
              ? `${formatDateOnly(due.dueDate)}${
                  dateCountdown ? ` · ${dateCountdown}` : ''
                }`
              : due?.dueOdometerKm !== null && due?.dueOdometerKm !== undefined
                ? `${distance(due.dueOdometerKm)}${
                    distanceCountdown ? ` · ${distanceCountdown}` : ''
                  }`
                : 'No reminder'}
          </dd>
        </div>
        {due?.dueOdometerKm !== null && due?.dueOdometerKm !== undefined ? (
          <div>
            <dt>Distance</dt>
            <dd>
              {distance(due.dueOdometerKm)}
              {distanceCountdown ? ` · ${distanceCountdown}` : ''}
            </dd>
          </div>
        ) : null}
      </dl>

      {due ? (
        <div className="reminder-card__progress">
          {due.dateProgress !== null ? (
            <span className="reminder-card__meter">
              <span className="reminder-card__meter-label">
                Date{due.reminder.interval_days !== null ? ` · every ${due.reminder.interval_days} days` : ''}
              </span>
              <span className="reminder-card__meter-track" aria-hidden="true">
                <span style={{ width: `${Math.round(due.dateProgress * 100)}%` }} />
              </span>
            </span>
          ) : null}
          {due.kmProgress !== null ? (
            <span className="reminder-card__meter">
              <span className="reminder-card__meter-label">
                Distance
                {due.reminder.interval_km !== null
                  ? ` · every ${distance(due.reminder.interval_km)}`
                  : ''}
              </span>
              <span className="reminder-card__meter-track" aria-hidden="true">
                <span style={{ width: `${Math.round(due.kmProgress * 100)}%` }} />
              </span>
            </span>
          ) : null}
        </div>
      ) : null}

      <p className="reminder-card__source">
        {source ?? 'No baseline yet.'}
        {readingText ? ` · ${readingText}` : ''}
      </p>
    </article>
  )
}
