import { useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFillUps, useMaintenance, useVehicle } from '../api/queries'
import type { FillUp } from '../api/fill-ups'
import type { MaintenanceRecord } from '../api/maintenance'
import { StatCards } from '../components/StatCards'
import { ErrorState, LoadingState } from '../components/PageState'
import { BackLink } from '../components/BackLink'
import { GranularityPicker } from '../components/GranularityPicker'
import { TimeRangePicker } from '../components/TimeRangePicker'
import { TrendChart } from '../components/TrendChart'
import { formatMoney, formatPricePerUnit } from '../currency'
import { useCurrency } from '../currency-context'
import { economyUnitLabel, loadEconomyUnit, type EconomyUnit } from '../economy'
import {
  aggregateSeries,
  buildMaintenanceSeries,
  buildStatSeries,
  buildStats,
} from '../stats'
import {
  filterByDateSpan,
  timeRangeSpan,
  type TimeRange,
} from '../time-range'
import {
  formatNumber,
  odometerUnitLabel,
  volumeUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

const EMPTY_FILL_UPS: FillUp[] = []
const EMPTY_MAINTENANCE: MaintenanceRecord[] = []

export function StatsPage() {
  const { vehicleId } = useParams()
  const location = useLocation()
  const cameFromHome = (location.state as { from?: string } | null)?.from === 'home'
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [economyUnit] = useState<EconomyUnit>(() => loadEconomyUnit(units))

  const vehicleQuery = useVehicle(vehicleId)
  const fillUpsQuery = useFillUps(vehicleId)
  const maintenanceQuery = useMaintenance(vehicleId)
  const vehicle = vehicleQuery.data ?? null
  const fillUps = fillUpsQuery.data ?? EMPTY_FILL_UPS
  const maintenance = maintenanceQuery.data ?? EMPTY_MAINTENANCE

  const [range, setRange] = useState<TimeRange>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [period, setPeriod] = useState<'week' | 'month'>('month')
  const span = useMemo(() => timeRangeSpan(range, from, to), [range, from, to])
  const filteredFillUps = useMemo(
    () => filterByDateSpan(fillUps, (fillUp) => fillUp.filled_at, span),
    [fillUps, span],
  )
  const filteredMaintenance = useMemo(
    () =>
      filterByDateSpan(
        maintenance,
        (record) => record.performed_at,
        span,
      ),
    [maintenance, span],
  )
  const stats = useMemo(
    () => buildStats(filteredFillUps, filteredMaintenance),
    [filteredFillUps, filteredMaintenance],
  )
  const rawSeries = useMemo(
    () => buildStatSeries(stats, units, economyUnit),
    [stats, units, economyUnit],
  )
  const series = useMemo(
    () => ({
      economy: rawSeries.economy,
      spend: aggregateSeries(rawSeries.spend, period, 'sum'),
      price: aggregateSeries(rawSeries.price, period, 'average'),
      distance: aggregateSeries(rawSeries.distance, period, 'sum'),
      maintenance: aggregateSeries(
        buildMaintenanceSeries(filteredMaintenance),
        period,
        'sum',
      ),
    }),
    [rawSeries, filteredMaintenance, period],
  )

  if (
    vehicleQuery.isPending ||
    fillUpsQuery.isPending ||
    maintenanceQuery.isPending
  ) {
    return <LoadingState label="Loading statistics…" />
  }

  if (
    vehicleQuery.isError ||
    fillUpsQuery.isError ||
    maintenanceQuery.isError ||
    !vehicle
  ) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to={cameFromHome ? '/' : '/vehicles'}>← Back</BackLink>
        </p>
        <ErrorState
          message={errorMessage(
            vehicleQuery.error ?? fillUpsQuery.error ?? maintenanceQuery.error,
          )}
        />
      </section>
    )
  }

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to={cameFromHome ? '/' : `/vehicles/${vehicle.id}`}>
          ← Back
        </BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Statistics</p>
          <h1>{vehicle.name}</h1>
        </div>
        <Link className="button button--ghost" to="/stats" viewTransition>
          All vehicles
        </Link>
      </header>

      <TimeRangePicker
        value={range}
        onChange={setRange}
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
      />
      <GranularityPicker value={period} onChange={setPeriod} />

      {stats.fillUpCount > 0 ? (
        <>
          <StatCards
            stats={stats}
            vehicle={vehicle}
            units={units}
            symbol={symbol}
            economyUnit={economyUnit}
          />

          {series.economy.length >= 2 ? (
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
          ) : null}

          <TrendChart
            title={`Spend per ${period} (${symbol})`}
            points={series.spend}
            variant="bar"
            formatTick={(value) => `${symbol}${formatNumber(value, 0)}`}
            formatValue={(value) => formatMoney(value, symbol)}
            showAverage
          />

          {series.maintenance.length >= 1 ? (
            <TrendChart
              title={`Maintenance per ${period} (${symbol})`}
              points={series.maintenance}
              variant="bar"
              formatTick={(value) => `${symbol}${formatNumber(value, 0)}`}
              formatValue={(value) => formatMoney(value, symbol)}
              showAverage
            />
          ) : null}

          {series.price.length >= 1 ? (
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
          ) : null}

          <TrendChart
            title={`Distance per ${period} (${odometerUnitLabel(units)})`}
            points={series.distance}
            variant="line"
            formatTick={(value) => formatNumber(value, 0)}
            formatValue={(value) =>
              `${formatNumber(value, 0)} ${odometerUnitLabel(units)}`
            }
            showAverage
          />
        </>
      ) : (
        <div className="empty-state">
          <h3>No fill-ups yet</h3>
          <p>Log a fill-up to see statistics for this vehicle.</p>
        </div>
      )}
    </section>
  )
}
