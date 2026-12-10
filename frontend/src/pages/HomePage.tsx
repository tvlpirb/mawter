import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFillUps, useMaintenance, useVehicles } from '../api/queries'
import type { FillUp } from '../api/fill-ups'
import type { MaintenanceRecord } from '../api/maintenance'
import { ChartCarousel, ChartSlide } from '../components/ChartCarousel'
import { ConnectivityBadge } from '../components/ConnectivityBadge'
import { MaintenanceSchedule } from '../components/MaintenanceSchedule'
import { ErrorState, LoadingState } from '../components/PageState'
import { SearchLink } from '../components/SearchLink'
import { StatCards } from '../components/StatCards'
import { SyncReviewBanner } from '../components/SyncReviewBanner'
import { TrendChart } from '../components/TrendChart'
import { VehicleAvatar } from '../components/VehicleAvatar'
import { formatMoney, formatPricePerUnit } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateShort } from '../dates'
import {
  economyUnitLabel,
  formatEconomy,
  loadEconomyUnit,
  type EconomyUnit,
} from '../economy'
import { buildFillUpLog } from '../fillup-log'
import { buildStatSeries, buildStats, aggregateSeries } from '../stats'
import { formatNumber, formatOdometer, volumeUnitLabel } from '../units'
import { useUnits } from '../units-context'

const ACTIVE_VEHICLE_KEY = 'mawter.activeVehicle'

const EMPTY_FILL_UPS: FillUp[] = []
const EMPTY_MAINTENANCE: MaintenanceRecord[] = []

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

type Props = {
  /** False while the home tab is kept mounted behind another tab. */
  active?: boolean
}

export function HomePage({ active = true }: Props) {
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

  const switcherRef = useRef<HTMLDivElement>(null)
  const [switcherIndicator, setSwitcherIndicator] = useState({
    left: 0,
    top: 0,
    width: 0,
  })
  const [animateSwitcher, setAnimateSwitcher] = useState(false)

  useLayoutEffect(() => {
    if (!active) {
      return
    }
    const container = switcherRef.current
    if (!container) {
      return
    }
    const measure = () => {
      const box = container.getBoundingClientRect()
      if (box.width === 0) {
        return
      }
      const selected = container.querySelector<HTMLElement>(
        '[role="tab"][aria-selected="true"]',
      )
      if (!selected) {
        return
      }
      const rect = selected.getBoundingClientRect()
      setSwitcherIndicator({
        left: rect.left - box.left,
        top: rect.bottom - box.top - 2,
        width: rect.width,
      })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [active, effectiveSelectedId, vehicles])

  const fillUpsQuery = useFillUps(effectiveSelectedId ?? undefined)
  const fillUps = fillUpsQuery.data ?? EMPTY_FILL_UPS
  const maintenanceQuery = useMaintenance(effectiveSelectedId ?? undefined)
  const maintenance = maintenanceQuery.data ?? EMPTY_MAINTENANCE

  const selectedVehicle =
    vehicles.find((vehicle) => vehicle.id === effectiveSelectedId) ?? null
  const stats = useMemo(
    () => buildStats(fillUps, maintenance),
    [fillUps, maintenance],
  )
  const series = useMemo(() => {
    const raw = buildStatSeries(stats, units, economyUnit)
    return {
      economy: raw.economy,
      spend: aggregateSeries(raw.spend, 'month', 'sum'),
      price: aggregateSeries(raw.price, 'month', 'average'),
    }
  }, [stats, units, economyUnit])
  const recent = useMemo(
    () => buildFillUpLog(fillUps).flatMap((month) => month.entries).slice(0, 3),
    [fillUps],
  )

  const loading =
    vehiclesQuery.isPending ||
    ((fillUpsQuery.isPending || maintenanceQuery.isPending) &&
      Boolean(effectiveSelectedId))
  const loadError =
    vehiclesQuery.error ?? fillUpsQuery.error ?? maintenanceQuery.error

  const statsUrl = effectiveSelectedId
    ? `/vehicles/${effectiveSelectedId}/stats`
    : '/vehicles'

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
        <h1>Mawter</h1>
        <span className="home__header-actions">
          <SearchLink compact />
          <ConnectivityBadge />
        </span>
      </header>

      {vehicles.length > 1 ? (
        <div
          className={`vehicle-switcher${
            animateSwitcher ? ' vehicle-switcher--animate' : ''
          }`}
          role="tablist"
          aria-label="Vehicle"
          ref={switcherRef}
        >
          {vehicles.map((vehicle) => (
            <button
              key={vehicle.id}
              type="button"
              role="tab"
              aria-selected={vehicle.id === effectiveSelectedId}
              className={`vehicle-switcher__item${
                vehicle.id === effectiveSelectedId ? ' vehicle-switcher__item--active' : ''
              }`}
              onClick={() => {
                setAnimateSwitcher(true)
                selectVehicle(vehicle.id)
              }}
            >
              <VehicleAvatar vehicle={vehicle} size="sm" />
              {vehicle.name}
            </button>
          ))}
          <span
            className="vehicle-switcher__indicator"
            style={{
              width: switcherIndicator.width,
              transform: `translate(${switcherIndicator.left}px, ${switcherIndicator.top}px)`,
            }}
            aria-hidden="true"
          />
        </div>
      ) : null}

      <SyncReviewBanner />

      {loading ? <LoadingState label="Loading…" /> : null}

      {!loading && loadError ? (
        <ErrorState
          message={errorMessage(loadError)}
          onRetry={() => {
            void vehiclesQuery.refetch()
            void fillUpsQuery.refetch()
            void maintenanceQuery.refetch()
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
          <MaintenanceSchedule vehicle={selectedVehicle} variant="compact" />

          {fillUps.length > 0 ? (
            <>
              <StatCards
                stats={stats}
                vehicle={selectedVehicle}
                units={units}
                symbol={symbol}
                economyUnit={economyUnit}
              />

              <section className="home-section">
                <header className="home-section__header">
                  <h2>Statistics</h2>
                  <Link to={statsUrl} state={{ from: 'home' }} viewTransition>
                    View all
                  </Link>
                </header>
                <ChartCarousel>
                  {series.economy.length >= 2 ? (
                    <ChartSlide to={statsUrl} state={{ from: 'home' }}>
                      <TrendChart
                        title={`Economy (${economyUnitLabel(economyUnit)})`}
                        points={series.economy}
                        variant="line"
                        formatTick={(value) => formatNumber(value, 1)}
                        formatValue={(value) =>
                          `${formatNumber(value, 1)} ${economyUnitLabel(economyUnit)}`
                        }
                        showAverage
                      />
                    </ChartSlide>
                  ) : null}

                  {series.spend.length >= 1 ? (
                    <ChartSlide to={statsUrl} state={{ from: 'home' }}>
                      <TrendChart
                        title={`Spend per month (${symbol})`}
                        points={series.spend}
                        variant="bar"
                        formatTick={(value) => `${symbol}${formatNumber(value, 0)}`}
                        formatValue={(value) => formatMoney(value, symbol)}
                        showAverage
                      />
                    </ChartSlide>
                  ) : null}

                  {series.price.length >= 1 ? (
                    <ChartSlide to={statsUrl} state={{ from: 'home' }}>
                      <TrendChart
                        title={`Fuel price (${symbol}/${volumeUnitLabel(units)})`}
                        points={series.price}
                        variant="line"
                        formatTick={(value) => formatNumber(value, 2)}
                        formatValue={(value) =>
                          `${formatPricePerUnit(value, symbol)}/${volumeUnitLabel(units)}`
                        }
                        showAverage
                      />
                    </ChartSlide>
                  ) : null}
                </ChartCarousel>
              </section>
            </>
          ) : (
            <div className="card home__card">
              <h2>{selectedVehicle.name}</h2>
              <p>No fill-ups yet. Log your first fill-up to see statistics.</p>
            </div>
          )}

          {recent.length > 0 ? (
            <section className="home-section">
              <header className="home-section__header">
                <h2>Recent</h2>
                <Link
                  to={`/vehicles/${effectiveSelectedId}?log=fuel`}
                  state={{ scrollTo: 'mileage-entries' }}
                  viewTransition
                >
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
