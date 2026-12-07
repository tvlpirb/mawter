import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFillUps, useVehicles } from '../api/queries'
import type { FillUp } from '../api/fill-ups'
import { ConnectivityBadge } from '../components/ConnectivityBadge'
import { ErrorState, LoadingState } from '../components/PageState'
import { TrendChart } from '../components/TrendChart'
import { VehicleAvatar } from '../components/VehicleAvatar'
import { formatMoney, formatPricePerUnit } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateShort } from '../dates'
import {
  convertKmPerL,
  economyUnitLabel,
  formatEconomy,
  loadEconomyUnit,
  type EconomyUnit,
} from '../economy'
import { buildFillUpLog } from '../fillup-log'
import { buildStats } from '../stats'
import {
  convertPricePerLiterToDisplay,
  formatCostPerDistance,
  formatNumber,
  formatOdometer,
  formatVolume,
  volumeUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

const ACTIVE_VEHICLE_KEY = 'driveiq.activeVehicle'

const EMPTY_FILL_UPS: FillUp[] = []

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

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-card">
      <span className="stat-card__label">{label}</span>
      <span className="stat-card__value">{value}</span>
    </div>
  )
}

export function HomePage() {
  const navigate = useNavigate()
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [economyUnit] = useState<EconomyUnit>(() => loadEconomyUnit(units))

  const vehiclesQuery = useVehicles('active')
  const vehicles = vehiclesQuery.data ?? []

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const savedId = loadActiveVehicleId()
  const effectiveSelectedId =
    selectedId && vehicles.some((vehicle) => vehicle.id === selectedId)
      ? selectedId
      : savedId && vehicles.some((vehicle) => vehicle.id === savedId)
        ? savedId
        : (vehicles[0]?.id ?? null)

  const fillUpsQuery = useFillUps(effectiveSelectedId ?? undefined)
  const fillUps = fillUpsQuery.data ?? EMPTY_FILL_UPS

  const selectedVehicle =
    vehicles.find((vehicle) => vehicle.id === effectiveSelectedId) ?? null
  const stats = useMemo(() => buildStats(fillUps), [fillUps])
  const recent = useMemo(
    () => buildFillUpLog(fillUps).flatMap((month) => month.entries).slice(0, 3),
    [fillUps],
  )

  const economySeries = useMemo(
    () =>
      stats.series
        .filter((point) => point.economyKmPerL !== null)
        .map((point) => ({
          label: formatDateShort(point.fillUp.filled_at),
          value: convertKmPerL(point.economyKmPerL as number, economyUnit),
        })),
    [stats.series, economyUnit],
  )

  const spendSeries = useMemo(
    () =>
      stats.series.map((point) => ({
        label: formatDateShort(point.fillUp.filled_at),
        value: point.cost,
      })),
    [stats.series],
  )

  const loading =
    vehiclesQuery.isPending || (fillUpsQuery.isPending && Boolean(effectiveSelectedId))
  const loadError = vehiclesQuery.error ?? fillUpsQuery.error

  const selectVehicle = (id: string) => {
    setSelectedId(id)
    saveActiveVehicleId(id)
  }

  const addFillUp = () => {
    if (effectiveSelectedId) {
      navigate(`/vehicles/${effectiveSelectedId}/fill-ups/new`, { viewTransition: true })
    } else {
      navigate('/vehicles/new', { viewTransition: true })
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
              aria-selected={vehicle.id === effectiveSelectedId}
              className={`vehicle-switcher__item${
                vehicle.id === effectiveSelectedId ? ' vehicle-switcher__item--active' : ''
              }`}
              onClick={() => selectVehicle(vehicle.id)}
            >
              <VehicleAvatar vehicle={vehicle} size="sm" />
              {vehicle.name}
            </button>
          ))}
        </div>
      ) : null}

      {loading ? <LoadingState label="Loading…" /> : null}

      {!loading && loadError ? (
        <ErrorState
          message={errorMessage(loadError)}
          onRetry={() => {
            void vehiclesQuery.refetch()
            void fillUpsQuery.refetch()
          }}
        />
      ) : null}

      {!loading && !loadError && vehicles.length === 0 ? (
        <div className="empty-state">
          <h3>No vehicles yet</h3>
          <p>Add your first vehicle to start logging.</p>
          <Link className="button button--primary" to="/vehicles/new" viewTransition>
            Add vehicle
          </Link>
        </div>
      ) : null}

      {!loading && !loadError && selectedVehicle ? (
        <>
          {fillUps.length > 0 ? (
            <>
              <div className="stats-grid">
                <StatCard
                  label="Odometer"
                  value={formatOdometer(
                    stats.currentOdometerKm ?? selectedVehicle.starting_odometer_km,
                    units,
                  )}
                />
                <StatCard
                  label="Distance"
                  value={formatOdometer(stats.totalDistanceKm, units)}
                />
                <StatCard label="Spent" value={formatMoney(stats.totalCost, symbol)} />
                <StatCard label="Fuel" value={formatVolume(stats.totalVolumeL, units)} />
                <StatCard
                  label="Avg economy"
                  value={formatEconomy(stats.averageEconomyKmPerL, economyUnit)}
                />
                <StatCard
                  label="Cost / distance"
                  value={
                    stats.totalDistanceKm > 0
                      ? formatCostPerDistance(
                          stats.totalCost,
                          stats.totalDistanceKm,
                          units,
                          symbol,
                        )
                      : '—'
                  }
                />
                <StatCard
                  label="Avg fuel price"
                  value={
                    stats.averagePricePerLiter !== null
                      ? `${formatPricePerUnit(
                          convertPricePerLiterToDisplay(stats.averagePricePerLiter, units),
                          symbol,
                        )}/${volumeUnitLabel(units)}`
                      : '—'
                  }
                />
                <StatCard label="Fill-ups" value={String(stats.fillUpCount)} />
              </div>

              {economySeries.length >= 2 ? (
                <TrendChart
                  title={`Economy (${economyUnitLabel(economyUnit)})`}
                  points={economySeries}
                  variant="line"
                  formatValue={(value) =>
                    `${formatNumber(value, 1)} ${economyUnitLabel(economyUnit)}`
                  }
                />
              ) : null}

              {spendSeries.length >= 1 ? (
                <TrendChart
                  title={`Spend (${symbol})`}
                  points={spendSeries}
                  variant="bar"
                  formatValue={(value) => formatMoney(value, symbol)}
                />
              ) : null}
            </>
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
                <Link to={`/vehicles/${effectiveSelectedId}`} viewTransition>
                  View all
                </Link>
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
