import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFillUps, useVehicle } from '../api/queries'
import type { FillUp } from '../api/fill-ups'
import { StatCards } from '../components/StatCards'
import { ErrorState, LoadingState } from '../components/PageState'
import { TrendChart } from '../components/TrendChart'
import { formatMoney, formatPricePerUnit } from '../currency'
import { useCurrency } from '../currency-context'
import { economyUnitLabel, loadEconomyUnit, type EconomyUnit } from '../economy'
import { buildStatSeries, buildStats } from '../stats'
import {
  formatNumber,
  odometerUnitLabel,
  volumeUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

const EMPTY_FILL_UPS: FillUp[] = []

export function StatsPage() {
  const { vehicleId } = useParams()
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [economyUnit] = useState<EconomyUnit>(() => loadEconomyUnit(units))

  const vehicleQuery = useVehicle(vehicleId)
  const fillUpsQuery = useFillUps(vehicleId)
  const vehicle = vehicleQuery.data ?? null
  const fillUps = fillUpsQuery.data ?? EMPTY_FILL_UPS

  const stats = useMemo(() => buildStats(fillUps), [fillUps])
  const series = useMemo(
    () => buildStatSeries(stats, units, economyUnit),
    [stats, units, economyUnit],
  )

  if (vehicleQuery.isPending || fillUpsQuery.isPending) {
    return <LoadingState label="Loading statistics…" />
  }

  if (vehicleQuery.isError || fillUpsQuery.isError || !vehicle) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <Link to="/vehicles">← Vehicles</Link>
        </p>
        <ErrorState message={errorMessage(vehicleQuery.error ?? fillUpsQuery.error)} />
      </section>
    )
  }

  return (
    <section className="page">
      <p className="breadcrumb">
        <Link to={`/vehicles/${vehicle.id}`} replace>
          ← {vehicle.name}
        </Link>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Statistics</p>
          <h1>{vehicle.name}</h1>
        </div>
      </header>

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
            title={`Spend (${symbol})`}
            points={series.spend}
            variant="bar"
            formatTick={(value) => `${symbol}${formatNumber(value, 0)}`}
            formatValue={(value) => formatMoney(value, symbol)}
            yUnit={symbol}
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
            />
          ) : null}

          <TrendChart
            title={`Distance (${odometerUnitLabel(units)})`}
            points={series.distance}
            variant="line"
            formatTick={(value) => formatNumber(value, 0)}
            formatValue={(value) =>
              `${formatNumber(value, 0)} ${odometerUnitLabel(units)}`
            }
            yUnit={odometerUnitLabel(units)}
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
