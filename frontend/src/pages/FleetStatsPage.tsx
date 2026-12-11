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
import { formatDateOnly } from '../dates'
import { formatEconomy, loadEconomyUnit, type EconomyUnit } from '../economy'
import { buildFleetBreakdown } from '../stats'
import {
  isDateSpanValid,
  timeRangeLabel,
  timeRangeSpan,
  type TimeRange,
} from '../time-range'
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

function spanText(from: string | null, to: string | null): string {
  if (from && to) {
    return `${formatDateOnly(from)} – ${formatDateOnly(to)}`
  }
  if (from) {
    return `Since ${formatDateOnly(from)}`
  }
  if (to) {
    return `Through ${formatDateOnly(to)}`
  }
  return 'All recorded activity'
}

export function FleetStatsPage() {
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [economyUnit] = useState<EconomyUnit>(() => loadEconomyUnit(units))
  const [range, setRange] = useState<TimeRange>('12m')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set())

  const { entries, pending, error } = useFleetData()

  const vehicles = useMemo(
    () => entries.map((entry) => entry.vehicle),
    [entries],
  )
  const includedEntries = useMemo(
    () => entries.filter((entry) => !excludedIds.has(entry.vehicle.id)),
    [entries, excludedIds],
  )
  const includedCount = vehicles.filter(
    (vehicle) => !excludedIds.has(vehicle.id),
  ).length
  const allIncluded = vehicles.length > 0 && includedCount === vehicles.length
  const someIncluded = includedCount > 0 && !allIncluded
  const noneIncluded = vehicles.length > 0 && includedCount === 0

  const span = useMemo(
    () => timeRangeSpan(range, from, to),
    [range, from, to],
  )
  const spanValid = isDateSpanValid(span.from, span.to)
  const breakdown = useMemo(
    () =>
      buildFleetBreakdown(
        spanValid ? includedEntries : [],
        spanValid ? span : { from: null, to: null },
      ),
    [includedEntries, span, spanValid],
  )

  const toggleVehicle = (vehicleId: string) => {
    setExcludedIds((current) => {
      const next = new Set(current)
      if (next.has(vehicleId)) {
        next.delete(vehicleId)
      } else {
        next.add(vehicleId)
      }
      return next
    })
  }

  const toggleAll = () => {
    setExcludedIds(
      allIncluded ? new Set(vehicles.map((vehicle) => vehicle.id)) : new Set(),
    )
  }

  const costByVehicle = useMemo(
    () =>
      breakdown.perVehicle
        .filter((vehicle) => vehicle.totalCost > 0)
        .map((vehicle) => ({
          label: vehicle.vehicle.name,
          value: vehicle.totalCost,
        })),
    [breakdown.perVehicle],
  )
  const monthPoints = useMemo(
    () =>
      breakdown.months.map((month) => ({
        date: `${month.key}-01`,
        label: month.label,
        value: month.totalCost,
      })),
    [breakdown.months],
  )

  const scopeTitle =
    vehicles.length === 0
      ? 'All vehicles'
      : noneIncluded
        ? 'No vehicles selected'
        : allIncluded
          ? 'All vehicles'
          : includedCount === 1
            ? (includedEntries[0]?.vehicle.name ?? '1 vehicle')
            : `${includedCount} vehicles`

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
      <header className="page-header" data-walkthrough="stats-header">
        <div>
          <p className="eyebrow">Statistics</p>
          <h1>{scopeTitle}</h1>
          <p className="subtitle">
            {timeRangeLabel(range)} · {spanText(span.from, span.to)}
          </p>
        </div>
        <SearchLink />
      </header>

      <TimeRangePicker
        value={range}
        onChange={setRange}
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
      />

      {vehicles.length > 0 ? (
        <fieldset className="fieldset scope-picker">
          <legend>Vehicles</legend>
          <div className="scope-picker__options">
            <label className="scope-picker__option">
              <input
                type="checkbox"
                checked={allIncluded}
                ref={(element) => {
                  if (element) {
                    element.indeterminate = someIncluded
                  }
                }}
                onChange={toggleAll}
              />
              All vehicles
            </label>
            {vehicles.map((vehicle) => (
              <label className="scope-picker__option" key={vehicle.id}>
                <input
                  type="checkbox"
                  checked={!excludedIds.has(vehicle.id)}
                  onChange={() => toggleVehicle(vehicle.id)}
                />
                {vehicle.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {vehicles.length === 0 ? (
        <div className="empty-state">
          <h3>No vehicles yet</h3>
          <p>Add a vehicle and log a fill-up to see fleet statistics.</p>
        </div>
      ) : noneIncluded ? (
        <div className="empty-state">
          <h3>Select at least one vehicle</h3>
          <p>Include a car above to build the fleet totals and monthly breakdown.</p>
        </div>
      ) : breakdown.fillUpCount > 0 ? (
        <>
          <div className="stats-grid">
            <StatCard label="Vehicles" value={String(breakdown.vehicleCount)} />
            <StatCard label="Fill-ups" value={String(breakdown.fillUpCount)} />
            <StatCard
              label="Total spend"
              value={formatMoney(breakdown.totalCost, symbol)}
            />
            <StatCard
              label="Maintenance"
              value={formatMoney(breakdown.maintenanceCost, symbol)}
            />
            <StatCard
              label="Fuel"
              value={formatVolume(breakdown.totalVolumeL, units)}
            />
            <StatCard
              label="Distance"
              value={formatOdometer(breakdown.totalDistanceKm, units)}
            />
            <StatCard
              label="Avg economy"
              value={formatEconomy(breakdown.averageEconomyKmPerL, economyUnit)}
            />
            <StatCard
              label="Cost / distance"
              value={
                breakdown.costPerDistance !== null
                  ? formatCostPerDistance(
                      breakdown.totalCost,
                      breakdown.totalDistanceKm,
                      units,
                      symbol,
                    )
                  : '—'
              }
            />
            <StatCard
              label="Avg fuel price"
              value={
                breakdown.averagePricePerLiter !== null
                  ? `${formatPricePerUnit(
                      convertPricePerLiterToDisplay(
                        breakdown.averagePricePerLiter,
                        units,
                      ),
                      symbol,
                    )}/${volumeUnitLabel(units)}`
                  : '—'
              }
            />
          </div>

          <TrendChart
            title={`Monthly spend, fuel + maintenance (${symbol})`}
            points={monthPoints}
            variant="bar"
            formatTick={(value) => `${symbol}${formatNumber(value, 0)}`}
            formatValue={(value) => formatMoney(value, symbol)}
            showAverage
          />

          <section className="stats-table-section">
            <h2>Monthly breakdown</h2>
            <div className="stats-table-wrap">
              <table className="stats-table">
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Fill-ups</th>
                    <th scope="col">Fuel</th>
                    <th scope="col">Maintenance</th>
                    <th scope="col">Total</th>
                    <th scope="col">Distance</th>
                    <th scope="col">Economy</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdown.months.map((month) => (
                    <tr key={month.key}>
                      <th scope="row">{month.label}</th>
                      <td>{month.fillUpCount}</td>
                      <td>{formatMoney(month.fuelCost, symbol)}</td>
                      <td>{formatMoney(month.maintenanceCost, symbol)}</td>
                      <td>{formatMoney(month.totalCost, symbol)}</td>
                      <td>{formatOdometer(month.distanceKm, units)}</td>
                      <td>{formatEconomy(month.economyKmPerL, economyUnit)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td>{breakdown.fillUpCount}</td>
                    <td>{formatMoney(breakdown.fuelCost, symbol)}</td>
                    <td>{formatMoney(breakdown.maintenanceCost, symbol)}</td>
                    <td>{formatMoney(breakdown.totalCost, symbol)}</td>
                    <td>{formatOdometer(breakdown.totalDistanceKm, units)}</td>
                    <td>
                      {formatEconomy(
                        breakdown.averageEconomyKmPerL,
                        economyUnit,
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {costByVehicle.length > 0 ? (
            <TrendChart
              title={`Spend by vehicle, fuel + maintenance (${symbol})`}
              points={costByVehicle}
              variant="bar"
              formatTick={(value) => `${symbol}${formatNumber(value, 0)}`}
              formatValue={(value) => formatMoney(value, symbol)}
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
