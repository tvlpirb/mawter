import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFleetData } from '../api/queries'
import { BackLink } from '../components/BackLink'
import { ErrorState, LoadingState } from '../components/PageState'
import { SearchLink } from '../components/SearchLink'
import { ServiceIcon } from '../components/ServiceIcon'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateShort, formatMonthYear } from '../dates'
import { recordServiceLabel } from '../maintenance-types'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'
import type { MaintenanceRecord } from '../api/maintenance'
import type { Vehicle } from '../api/vehicles'

type HistoryEntry = {
  vehicle: Vehicle
  record: MaintenanceRecord
}

function recordDate(record: MaintenanceRecord): string {
  return record.performed_at
}

/** Every logged service across the fleet, newest first. */
export function FleetServiceHistoryPage() {
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const fleet = useFleetData('active')
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const requestedVehicle = searchParams.get('vehicle')
  const vehicle =
    fleet.entries.find((entry) => entry.vehicle.id === requestedVehicle)?.vehicle ??
    null

  const entries = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return fleet.entries
      .flatMap((entry) =>
        entry.maintenance.map((record) => ({
          vehicle: entry.vehicle,
          record,
        })),
      )
      .filter((entry) => {
        if (vehicle && entry.vehicle.id !== vehicle.id) {
          return false
        }
        if (!needle) {
          return true
        }
        return `${recordServiceLabel(entry.record)} ${entry.record.vendor ?? ''} ${
          entry.record.notes ?? ''
        } ${entry.vehicle.name}`
          .toLowerCase()
          .includes(needle)
      })
      .sort((a, b) =>
        recordDate(a.record) === recordDate(b.record)
          ? a.record.created_at < b.record.created_at
            ? 1
            : -1
          : recordDate(a.record) < recordDate(b.record)
            ? 1
            : -1,
      )
  }, [fleet.entries, search, vehicle])

  const months = useMemo(() => {
    const groups = new Map<string, HistoryEntry[]>()
    for (const entry of entries) {
      const key = entry.record.performed_at.slice(0, 7)
      const list = groups.get(key) ?? []
      list.push(entry)
      groups.set(key, list)
    }
    return Array.from(groups)
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([key, list]) => ({
        key,
        label: formatMonthYear(`${key}-01`),
        entries: list,
      }))
  }, [entries])

  if (fleet.pending) {
    return <LoadingState label="Loading service history…" />
  }

  if (fleet.error) {
    return (
      <section className="page">
        <ErrorState message={errorMessage(fleet.error)} />
      </section>
    )
  }

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to="/service">← Service</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Service</p>
          <h1>Service history</h1>
          <p className="subtitle">
            {entries.length} logged service{entries.length === 1 ? '' : 's'} across
            active vehicles
          </p>
        </div>
        <SearchLink />
      </header>

      <div className="reminders-overview">
        <label className="reminders-filter" htmlFor="history-vehicle">
          Vehicle
          <select
            id="history-vehicle"
            value={vehicle?.id ?? ''}
            onChange={(event) => {
              const next = event.target.value
              const params = new URLSearchParams(searchParams)
              if (next) {
                params.set('vehicle', next)
              } else {
                params.delete('vehicle')
              }
              setSearchParams(params, { replace: true })
            }}
          >
            <option value="">All vehicles</option>
            {fleet.entries.map((entry) => (
              <option key={entry.vehicle.id} value={entry.vehicle.id}>
                {entry.vehicle.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field records-search">
          <span>Search</span>
          <input
            value={search}
            placeholder="Service, vendor, note, or vehicle"
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>

      {entries.length === 0 ? (
        <div className="empty-state">
          <h2>No service history yet</h2>
          <p>
            Log a service from Service or a vehicle screen and it will appear
            here.
          </p>
          <Link className="button button--primary" to="/service" viewTransition>
            Back to Service
          </Link>
        </div>
      ) : (
        months.map((month) => (
          <section className="activity-month" key={month.key}>
            <h2 className="activity-month__title">{month.label}</h2>
            <ul className="activity-list">
              {month.entries.map(({ vehicle: entryVehicle, record }) => (
                <li key={record.id}>
                  <Link
                    className="activity-row"
                    to={`/vehicles/${entryVehicle.id}/maintenance/service/${encodeURIComponent(record.service_type)}`}
                    viewTransition
                  >
                    <span className="activity-row__date">
                      {formatDateShort(record.performed_at)}
                    </span>
                    <span className="activity-row__meta">
                      <strong>{entryVehicle.name}</strong>
                      <span className="activity-row__detail">
                        <ServiceIcon serviceType={record.service_type} inline />
                        {recordServiceLabel(record)} ·{' '}
                        {formatOdometer(record.odometer_km, units)}
                        {record.vendor ? ` · ${record.vendor}` : ''}
                      </span>
                    </span>
                    <span className="activity-row__economy">
                      {record.cost === null ? '—' : formatMoney(record.cost, symbol)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  )
}
