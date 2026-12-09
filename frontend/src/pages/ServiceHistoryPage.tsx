import { Link, useParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import {
  useFillUps,
  useMaintenance,
  useReminders,
  useVehicle,
} from '../api/queries'
import { BackLink } from '../components/BackLink'
import { ErrorState, LoadingState } from '../components/PageState'
import { ServiceIcon } from '../components/ServiceIcon'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateOnly, todayISO } from '../dates'
import { nextServiceText, type ScheduleRow } from '../maintenance-schedule'
import { maintenanceTypeLabel, recordServiceTypes } from '../maintenance-types'
import { describeReminder, type ReminderStatus } from '../reminders'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

const STATUS_LABEL: Record<ReminderStatus, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  upcoming: 'Upcoming',
  not_started: 'Not started',
  completed: 'Completed',
}

/** Every record for one service type, with its cost and due summary. */
export function ServiceHistoryPage() {
  const { vehicleId, serviceType = '' } = useParams()
  const { units } = useUnits()
  const { symbol } = useCurrency()

  const vehicleQuery = useVehicle(vehicleId)
  const recordsQuery = useMaintenance(vehicleId)
  const remindersQuery = useReminders(vehicleId)
  const fillUpsQuery = useFillUps(vehicleId)

  const vehicle = vehicleQuery.data ?? null
  const allRecords = recordsQuery.data ?? []
  const reminders = remindersQuery.data ?? []
  const fillUps = fillUpsQuery.data ?? []

  const label = maintenanceTypeLabel(serviceType)

  if (!vehicleId) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/vehicles">← Back</BackLink>
        </p>
        <ErrorState message="Vehicle not found." />
      </section>
    )
  }

  const loading =
    vehicleQuery.isPending ||
    recordsQuery.isPending ||
    remindersQuery.isPending ||
    fillUpsQuery.isPending

  if (loading) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to={`/vehicles/${vehicleId}?log=maintenance`}>
            ← Maintenance
          </BackLink>
        </p>
        <LoadingState label="Loading service history…" />
      </section>
    )
  }

  const firstError =
    vehicleQuery.error ??
    recordsQuery.error ??
    remindersQuery.error ??
    fillUpsQuery.error

  if (firstError || !vehicle) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to={`/vehicles/${vehicleId}?log=maintenance`}>
            ← Maintenance
          </BackLink>
        </p>
        <ErrorState
          message={errorMessage(firstError)}
          onRetry={() => {
            void vehicleQuery.refetch()
            void recordsQuery.refetch()
            void remindersQuery.refetch()
            void fillUpsQuery.refetch()
          }}
        />
      </section>
    )
  }

  const records = allRecords
    .filter((record) => recordServiceTypes(record).includes(serviceType))
    .sort((a, b) =>
      a.performed_at === b.performed_at
        ? b.odometer_km - a.odometer_km
        : a.performed_at < b.performed_at
          ? 1
          : -1,
    )

  const reminder =
    reminders.find((entry) => entry.service_type === serviceType) ?? null
  const due = reminder
    ? describeReminder(reminder, allRecords, fillUps, vehicle, todayISO())
    : null
  const row: ScheduleRow = {
    serviceType,
    lastRecord: records[0] ?? null,
    reminder,
    due,
    status: due?.status ?? 'untracked',
  }

  const totalCost = records.reduce(
    (sum, record) => sum + (record.cost ?? 0),
    0,
  )
  const hasCost = records.some((record) => record.cost !== null)
  const lastRecord = records[0] ?? null
  const nextText = nextServiceText(
    row,
    formatDateOnly,
    (km) => formatOdometer(km, units),
  )

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to={`/vehicles/${vehicleId}?log=maintenance`}>
          ← Maintenance
        </BackLink>
      </p>

      <header className="service-history__header">
        <span className="service-history__icon">
          <ServiceIcon serviceType={serviceType} />
        </span>
        <div>
          <p className="eyebrow">Service history</p>
          <h1>{label}</h1>
          <p className="subtitle">{vehicle.name}</p>
        </div>
        {!vehicle.archived_at ? (
          <span className="detail-actions">
            <Link
              className="button button--ghost button--sm"
              to={`/vehicles/${vehicleId}/maintenance/new?service_type=${encodeURIComponent(serviceType)}`}
              viewTransition
            >
              Log service
            </Link>
            <Link
              className="button button--primary button--sm"
              to={
                reminder
                  ? `/vehicles/${vehicleId}/reminders/${reminder.id}/edit`
                  : `/vehicles/${vehicleId}/reminders/new?service_type=${encodeURIComponent(serviceType)}`
              }
              viewTransition
            >
              {reminder ? 'Edit reminder' : 'Add reminder'}
            </Link>
          </span>
        ) : null}
      </header>

      <div className="stats-grid service-history__stats">
        <div className="stat-card">
          <span className="stat-card__label">Services</span>
          <span className="stat-card__value">{records.length}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">Total spent</span>
          <span className="stat-card__value">
            {hasCost ? formatMoney(totalCost, symbol) : '—'}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">Last service</span>
          <span className="stat-card__value">
            {lastRecord
              ? formatDateOnly(lastRecord.performed_at)
              : 'Never logged'}
          </span>
          {lastRecord ? (
            <span className="service-history__detail">
              {formatOdometer(lastRecord.odometer_km, units)}
            </span>
          ) : null}
        </div>
        <div className="stat-card">
          <span className="stat-card__label">Next due</span>
          <span className="stat-card__value">{nextText}</span>
          {due ? (
            <span className={`badge badge--${due.status}`}>
              {STATUS_LABEL[due.status]}
            </span>
          ) : (
            <span className="service-history__detail">No reminder set</span>
          )}
        </div>
      </div>

      <div className="maintenance">
        <div className="maintenance__header">
          <h2>All records</h2>
          {records.length > 0 ? (
            <span className="muted">
              {records.length} service{records.length === 1 ? '' : 's'}
            </span>
          ) : null}
        </div>

        {records.length === 0 ? (
          <div className="empty-state">
            <h3>No {label.toLowerCase()} records yet</h3>
            <p>
              {vehicle.archived_at
                ? 'This vehicle has no recorded service of this type.'
                : 'Log this service to start tracking its cost and interval.'}
            </p>
          </div>
        ) : (
          <ul className="maintenance-timeline">
            {records.map((record) => (
              <li className="maintenance-entry" key={record.id}>
                <span className="maintenance-entry__marker">
                  <ServiceIcon serviceType={record.service_type} />
                </span>
                <div className="maintenance-entry__content">
                  <div className="maintenance-entry__head">
                    <span className="maintenance-entry__type">{label}</span>
                    <span className="maintenance-entry__cost">
                      {record.cost === null
                        ? '—'
                        : formatMoney(record.cost, symbol)}
                    </span>
                  </div>
                  <span className="maintenance-entry__meta">
                    {formatDateOnly(record.performed_at)} ·{' '}
                    {formatOdometer(record.odometer_km, units)}
                    {record.vendor ? ` · ${record.vendor}` : ''}
                  </span>
                  {record.notes ? (
                    <span className="service-history__notes">
                      {record.notes}
                    </span>
                  ) : null}
                  {record.items?.length ? (
                    <ul className="maintenance-entry__items">
                      {record.items.map((item) => (
                        <li key={item.id}>
                          <span>{item.name}</span>
                          <span>{formatMoney(item.cost, symbol)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {!vehicle.archived_at ? (
                    <span className="maintenance-entry__actions">
                      <Link
                        to={`/vehicles/${vehicleId}/maintenance/${record.id}/edit`}
                        viewTransition
                      >
                        Edit
                      </Link>
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
