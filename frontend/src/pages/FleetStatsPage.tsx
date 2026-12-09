import { useMemo, useState } from 'react'

import { errorMessage } from '../api/client'
import { useFleetData } from '../api/queries'
import { ErrorState, LoadingState } from '../components/PageState'
import { BackLink } from '../components/BackLink'
import { SearchLink } from '../components/SearchLink'
import { TimeRangePicker } from '../components/TimeRangePicker'
import { TrendChart } from '../components/TrendChart'
import { formatMoney, formatPricePerUnit } from '../currency'
import { useCurrency } from '../currency-context'
import { formatEconomy, loadEconomyUnit, type EconomyUnit } from '../economy'
import { buildFleetStats } from '../stats'
import { filterFillUpsByRange, type TimeRange } from '../time-range'
import {
  convertPricePerLiterToDisplay,
  formatCostPerDistance,
  formatNumber,
  formatOdometer,
  formatVolume,
  volumeUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-card">
      <span className="stat-card__label">{label}</span>
      <span className="stat-card__value">{value}</span>
    </div>
  )
}

export function FleetStatsPage() {
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [economyUnit] = useState<EconomyUnit>(() => loadEconomyUnit(units))
  const [range, setRange] = useState<TimeRange>('all')

  const { entries, pending, error } = useFleetData()

  const filtered = useMemo(
    () =>
      entries.map((entry) => ({
        vehicle: entry.vehicle,
        fillUps: filterFillUpsByRange(entry.fillUps, range),
      })),
    [entries, range],
  )
  const stats = useMemo(() => buildFleetStats(filtered), [filtered])
  const costByVehicle = useMemo(
    () =>
      stats.perVehicle
        .filter((vehicle) => vehicle.totalCost > 0)
        .map((vehicle) => ({
          label: vehicle.vehicle.name,
          value: vehicle.totalCost,
        })),
    [stats.perVehicle],
  )

  if (pending) {
    return <LoadingState label="Loading statistics…" />
  }

  if (error) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/">← Back</BackLink>
        </p>
        <ErrorState message={errorMessage(error)} />
      </section>
    )
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Statistics</p>
          <h1>All vehicles</h1>
        </div>
        <SearchLink />
      </header>

      <TimeRangePicker value={range} onChange={setRange} />

      {stats.fillUpCount > 0 ? (
        <>
          <div className="stats-grid">
            <StatCard label="Vehicles" value={String(stats.vehicleCount)} />
            <StatCard label="Fill-ups" value={String(stats.fillUpCount)} />
            <StatCard
              label="Total spend"
              value={formatMoney(stats.totalCost, symbol)}
            />
            <StatCard
              label="Maintenance"
              value={formatMoney(stats.maintenanceCost, symbol)}
            />
            <StatCard label="Fuel" value={formatVolume(stats.totalVolumeL, units)} />
            <StatCard
              label="Distance"
              value={formatOdometer(stats.totalDistanceKm, units)}
            />
            <StatCard
              label="Avg economy"
              value={formatEconomy(stats.averageEconomyKmPerL, economyUnit)}
            />
            <StatCard
              label="Cost / distance"
              value={
                stats.costPerDistance !== null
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
          </div>

          {costByVehicle.length > 0 ? (
            <TrendChart
              title={`Spend by vehicle, fuel + maintenance (${symbol})`}
              points={costByVehicle}
              variant="bar"
              formatTick={(value) => `${symbol}${formatNumber(value, 0)}`}
              formatValue={(value) => formatMoney(value, symbol)}
              yUnit={symbol}
              showAverage
            />
          ) : null}
        </>
      ) : (
        <div className="empty-state">
          <h3>No fill-ups in this range</h3>
          <p>Try a wider time range.</p>
        </div>
      )}
    </section>
  )
}
