import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { listFillUps, type FillUp } from '../api/fill-ups'
import { listVehicles, type Vehicle } from '../api/vehicles'
import { ConnectivityBadge } from '../components/ConnectivityBadge'
import { ErrorState, LoadingState } from '../components/PageState'
import { VehicleAvatar } from '../components/VehicleAvatar'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateShort } from '../dates'
import { formatEconomy, loadEconomyUnit, type EconomyUnit } from '../economy'
import { buildFillUpLog, buildFillUpSummary } from '../fillup-log'
import { formatCostPerDistance, formatOdometer } from '../units'
import { useUnits } from '../units-context'

const ACTIVE_VEHICLE_KEY = 'driveiq.activeVehicle'

function loadActiveVehicleId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_VEHICLE_KEY)
  } catch {
    return null
  }
}

function saveActiveVehicleId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_VEHICLE_KEY, id)
  } catch {
    // A blocked storage API should not break the app.
  }
}

export function HomePage() {
  const navigate = useNavigate()
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [economyUnit] = useState<EconomyUnit>(() => loadEconomyUnit(units))

  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [fillUps, setFillUps] = useState<FillUp[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    listVehicles('active')
      .then((data) => {
        if (!active) {
          return
        }
        setVehicles(data)
        const saved = loadActiveVehicleId()
        setSelectedId(
          data.find((vehicle) => vehicle.id === saved)?.id ?? data[0]?.id ?? null,
        )
        if (data.length === 0) {
          setStatus('ready')
        }
      })
      .catch((loadError) => {
        if (active) {
          setError(errorMessage(loadError))
          setStatus('error')
        }
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!selectedId) {
      return
    }
    let active = true
    listFillUps(selectedId)
      .then((data) => {
        if (active) {
          setFillUps(data)
          setStatus('ready')
        }
      })
      .catch((loadError) => {
        if (active) {
          setError(errorMessage(loadError))
          setStatus('error')
        }
      })
    return () => {
      active = false
    }
  }, [selectedId, reloadKey])

  const selectedVehicle = vehicles.find((vehicle) => vehicle.id === selectedId) ?? null
  const summary = useMemo(() => buildFillUpSummary(fillUps), [fillUps])
  const recent = useMemo(
    () => buildFillUpLog(fillUps).flatMap((month) => month.entries).slice(0, 3),
    [fillUps],
  )

  const selectVehicle = (id: string) => {
    setSelectedId(id)
    setStatus('loading')
    saveActiveVehicleId(id)
  }

  const addFillUp = () => {
    if (selectedId) {
      navigate(`/vehicles/${selectedId}/fill-ups/new`)
    } else {
      navigate('/vehicles/new')
    }
  }

  return (
    <section className="page home">
      <header className="home__header">
        <h1>drive-IQ</h1>
        <ConnectivityBadge />
      </header>

      {vehicles.length > 1 ? (
        <div className="vehicle-switcher" role="tablist" aria-label="Vehicle">
          {vehicles.map((vehicle) => (
            <button
              key={vehicle.id}
              type="button"
              role="tab"
              aria-selected={vehicle.id === selectedId}
              className={`vehicle-switcher__item${
                vehicle.id === selectedId ? ' vehicle-switcher__item--active' : ''
              }`}
              onClick={() => selectVehicle(vehicle.id)}
            >
              <VehicleAvatar vehicle={vehicle} size="sm" />
              {vehicle.name}
            </button>
          ))}
        </div>
      ) : null}

      {status === 'loading' ? <LoadingState label="Loading…" /> : null}

      {status === 'error' ? (
        <ErrorState
          message={error}
          onRetry={() => {
            setStatus('loading')
            setReloadKey((key) => key + 1)
          }}
        />
      ) : null}

      {status === 'ready' && vehicles.length === 0 ? (
        <div className="empty-state">
          <h3>No vehicles yet</h3>
          <p>Add your first vehicle to start logging.</p>
          <Link className="button button--primary" to="/vehicles/new">
            Add vehicle
          </Link>
        </div>
      ) : null}

      {status === 'ready' && selectedVehicle ? (
        <>
          {fillUps.length > 0 ? (
            <div className="log-summary">
              <div className="log-summary__grid">
                <div className="log-summary__stat">
                  <span className="log-summary__label">Odometer</span>
                  <span className="log-summary__value">
                    {formatOdometer(
                      summary.currentOdometerKm ?? selectedVehicle.starting_odometer_km,
                      units,
                    )}
                  </span>
                </div>
                <div className="log-summary__stat">
                  <span className="log-summary__label">Distance</span>
                  <span className="log-summary__value">
                    {formatOdometer(summary.totalDistanceKm, units)}
                  </span>
                </div>
                <div className="log-summary__stat">
                  <span className="log-summary__label">Spent</span>
                  <span className="log-summary__value">
                    {formatMoney(summary.totalCost, symbol)}
                  </span>
                </div>
                <div className="log-summary__stat">
                  <span className="log-summary__label">Avg economy</span>
                  <span className="log-summary__value">
                    {formatEconomy(summary.averageEconomyKmPerL, economyUnit)}
                  </span>
                </div>
              </div>
              {summary.lastFilledAt ? (
                <div className="log-summary__footer">
                  Last fill {formatDateShort(summary.lastFilledAt)}
                  {summary.totalDistanceKm > 0
                    ? ` · ${formatCostPerDistance(
                        summary.totalCost,
                        summary.totalDistanceKm,
                        units,
                        symbol,
                      )}`
                    : ''}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="card home__card">
              <h2>{selectedVehicle.name}</h2>
              <p>No fill-ups yet. Log your first fill-up to see a summary.</p>
            </div>
          )}

          {recent.length > 0 ? (
            <section className="home-section">
              <header className="home-section__header">
                <h2>Recent</h2>
                <Link to={`/vehicles/${selectedId}`}>View all</Link>
              </header>
              <ul className="recent-list">
                {recent.map(({ fillUp, economyKmPerL }) => (
                  <li className="recent-row" key={fillUp.id}>
                    <span className="recent-row__date">
                      {formatDateShort(fillUp.filled_at)}
                    </span>
                    <span className="recent-row__meta">
                      {formatOdometer(fillUp.odometer_km, units)} ·{' '}
                      {formatMoney(
                        fillUp.volume_l * fillUp.price_per_liter,
                        symbol,
                      )}
                    </span>
                    <span className="recent-row__economy">
                      {formatEconomy(economyKmPerL, economyUnit)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}

      <button
        type="button"
        className="fab"
        aria-label="Add fill-up"
        onClick={addFillUp}
      >
        +
      </button>
    </section>
  )
}
