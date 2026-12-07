import { useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFillUps, useVehicle } from '../api/queries'
import type { FillUp } from '../api/fill-ups'
import { StatCards } from '../components/StatCards'
import { ErrorState, LoadingState } from '../components/PageState'
import { BACK_STATE } from '../navigation'
import { GranularityPicker } from '../components/GranularityPicker'
import { TimeRangePicker } from '../components/TimeRangePicker'
import { TrendChart } from '../components/TrendChart'
import { formatMoney, formatPricePerUnit } from '../currency'
import { useCurrency } from '../currency-context'
import { economyUnitLabel, loadEconomyUnit, type EconomyUnit } from '../economy'
import { aggregateSeries, buildStatSeries, buildStats } from '../stats'
import { filterFillUpsByRange, type TimeRange } from '../time-range'
import {
  formatNumber,
  odometerUnitLabel,
  volumeUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

const EMPTY_FILL_UPS: FillUp[] = []

export function StatsPage() {
  const { vehicleId } = useParams()
  const location = useLocation()
  const cameFromHome = (location.state as { from?: string } | null)?.from === 'home'
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [economyUnit] = useState<EconomyUnit>(() => loadEconomyUnit(units))

  const vehicleQuery = useVehicle(vehicleId)
  const fillUpsQuery = useFillUps(vehicleId)
  const vehicle = vehicleQuery.data ?? null
  const fillUps = fillUpsQuery.data ?? EMPTY_FILL_UPS

  const [range, setRange] = useState<TimeRange>('all')
  const [period, setPeriod] = useState<'week' | 'month'>('month')
  const filteredFillUps = useMemo(
    () => filterFillUpsByRange(fillUps, range),
    [fillUps, range],
  )
  const stats = useMemo(() => buildStats(filteredFillUps), [filteredFillUps])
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
    }),
    [rawSeries, period],
  )

  if (vehicleQuery.isPending || fillUpsQuery.isPending) {
    return <LoadingState label="Loading statistics…" />
  }

  if (vehicleQuery.isError || fillUpsQuery.isError || !vehicle) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <Link
            to={cameFromHome ? '/' : '/vehicles'}
            replace
            state={BACK_STATE}
            viewTransition
          >
            ← Back
          </Link>
        </p>
        <ErrorState message={errorMessage(vehicleQuery.error ?? fillUpsQuery.error)} />
      </section>
    )
  }

  return (
    <section className="page">
      <p className="breadcrumb">
        <Link
          to={cameFromHome ? '/' : `/vehicles/${vehicle.id}`}
          replace
          state={BACK_STATE}
          viewTransition
        >
          {cameFromHome ? '← Home' : `← ${vehicle.name}`}
        </Link>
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

      <TimeRangePicker value={range} onChange={setRange} />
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
              yUnit={economyUnitLabel(economyUnit)}
            />
          ) : null}

          <TrendChart
            title={`Spend per ${period} (${symbol})`}
            points={series.spend}
            variant="bar"
            formatTick={(value) => `${symbol}${formatNumber(value, 0)}`}
            formatValue={(value) => formatMoney(value, symbol)}
            yUnit={symbol}
            showAverage
          />

          {series.price.length >= 1 ? (
            <TrendChart
              title={`Fuel price (${symbol}/${volumeUnitLabel(units)})`}
              points={series.price}
              variant="line"
              formatTick={(value) => formatNumber(value, 2)}
              formatValue={(value) =>
                `${formatPricePerUnit(value, symbol)}/${volumeUnitLabel(units)}`
              }
              yUnit={`${symbol}/${volumeUnitLabel(units)}`}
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
            yUnit={odometerUnitLabel(units)}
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
