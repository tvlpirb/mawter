import { useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFleetData } from '../api/queries'
import { BackLink } from '../components/BackLink'
import { Highlight } from '../components/Highlight'
import { ErrorState } from '../components/PageState'
import { ServiceIcon } from '../components/ServiceIcon'
import { VehicleAvatar } from '../components/VehicleAvatar'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateShort } from '../dates'
import { recordServiceLabel } from '../maintenance-types'
import { searchAll } from '../search'
import { formatOdometer, formatVolume } from '../units'
import { useUnits } from '../units-context'

const MAX_GROUP = 20

export function SearchPage() {
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') ?? ''
  const updateQuery = (value: string) => {
    setSearchParams(value ? { q: value } : {}, { replace: true })
  }
  const fleet = useFleetData('all')
  const results = useMemo(
    () => searchAll(fleet.entries, query),
    [fleet.entries, query],
  )
  const trimmed = query.trim()
  const searching = trimmed.length > 0

  return (
    <section className="page search-page">
      <p className="breadcrumb">
        <BackLink to="/">← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Everything</p>
          <h1>Search</h1>
        </div>
      </header>

      <div className="search-box" role="search">
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          aria-label="Search everything"
          placeholder="Vehicle, station, service, note…"
          value={query}
          autoFocus
          onChange={(event) => updateQuery(event.target.value)}
        />
        {query ? (
          <button
            type="button"
            className="search-clear"
            aria-label="Clear search"
            onClick={() => {
              updateQuery('')
              inputRef.current?.focus()
            }}
          >
            ×
          </button>
        ) : null}
      </div>

      <p className="search-hint" role="status">
        {searching
          ? fleet.pending && results.total === 0
            ? 'Loading logs…'
            : results.total === 0
              ? `No matches for “${trimmed}”.`
              : `${results.total} match${results.total === 1 ? '' : 'es'} across vehicles and logs.`
          : 'Search every vehicle, fuel log, and service. Press / or ⌘K from anywhere.'}
      </p>

      {fleet.error ? (
        <ErrorState message={errorMessage(fleet.error)} />
      ) : null}

      {searching && results.vehicles.length > 0 ? (
        <section className="search-group">
          <h2 className="search-group__title">Vehicles</h2>
          <ul className="search-list">
            {results.vehicles.slice(0, MAX_GROUP).map(({ vehicle }) => (
              <li key={vehicle.id}>
                <Link
                  className="search-hit"
                  to={`/vehicles/${vehicle.id}`}
                  viewTransition
                >
                  <VehicleAvatar vehicle={vehicle} size="sm" />
                  <span className="search-hit__body">
                    <span className="search-hit__title">
                      <Highlight text={vehicle.name} query={trimmed} />
                    </span>
                    <span className="search-hit__meta">
                      <Highlight
                        text={`${vehicle.make} ${vehicle.model} · ${vehicle.year}`}
                        query={trimmed}
                      />
                      {vehicle.license_plate
                        ? ` · ${vehicle.license_plate}`
                        : ''}
                      {vehicle.archived_at ? ' · Archived' : ''}
                    </span>
                  </span>
                  <span className="search-hit__kind">Vehicle</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {searching && results.fillUps.length > 0 ? (
        <section className="search-group">
          <h2 className="search-group__title">Fuel</h2>
          <ul className="search-list">
            {results.fillUps.slice(0, MAX_GROUP).map(({ vehicle, fillUp }) => {
              const total = fillUp.volume_l * fillUp.price_per_liter
              return (
                <li key={fillUp.id}>
                  <Link
                    className="search-hit"
                    to={`/vehicles/${vehicle.id}?log=fuel`}
                    viewTransition
                  >
                    <span className="search-hit__date">
                      {formatDateShort(fillUp.filled_at)}
                    </span>
                    <span className="search-hit__body">
                      <span className="search-hit__title">
                        <Highlight
                          text={fillUp.station || 'Fill-up'}
                          query={trimmed}
                        />
                      </span>
                      <span className="search-hit__meta">
                        <Highlight text={vehicle.name} query={trimmed} /> ·{' '}
                        {formatOdometer(fillUp.odometer_km, units)} ·{' '}
                        {formatVolume(fillUp.volume_l, units)} ·{' '}
                        {formatMoney(total, symbol)}
                        {fillUp.notes ? ` · ${fillUp.notes}` : ''}
                      </span>
                    </span>
                    <span className="search-hit__kind">Fuel</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {searching && results.maintenance.length > 0 ? (
        <section className="search-group">
          <h2 className="search-group__title">Maintenance</h2>
          <ul className="search-list">
            {results.maintenance
              .slice(0, MAX_GROUP)
              .map(({ vehicle, record }) => (
                <li key={record.id}>
                  <Link
                    className="search-hit"
                    to={`/vehicles/${vehicle.id}/maintenance/service/${encodeURIComponent(record.service_type)}`}
                    viewTransition
                  >
                    <span className="search-hit__date">
                      {formatDateShort(record.performed_at)}
                    </span>
                    <span className="search-hit__body">
                      <span className="search-hit__title">
                        <ServiceIcon
                          serviceType={record.service_type}
                          inline
                        />{' '}
                        <Highlight
                          text={recordServiceLabel(record)}
                          query={trimmed}
                        />
                      </span>
                      <span className="search-hit__meta">
                        <Highlight text={vehicle.name} query={trimmed} /> ·{' '}
                        {formatOdometer(record.odometer_km, units)}
                        {record.cost === null
                          ? ''
                          : ` · ${formatMoney(record.cost, symbol)}`}
                        {record.vendor ? ` · ${record.vendor}` : ''}
                        {record.notes ? ` · ${record.notes}` : ''}
                      </span>
                    </span>
                    <span className="search-hit__kind">Service</span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </section>
  )
}
