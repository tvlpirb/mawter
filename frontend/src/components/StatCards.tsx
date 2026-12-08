import type { Vehicle } from '../api/vehicles'
import { formatMoney, formatPricePerUnit, type CurrencySymbol } from '../currency'
import { formatEconomy, type EconomyUnit } from '../economy'
import type { VehicleStats } from '../stats'
import {
  convertPricePerLiterToDisplay,
  formatCostPerDistance,
  formatOdometer,
  formatVolume,
  volumeUnitLabel,
  type UnitSystem,
} from '../units'

type Props = {
  stats: VehicleStats
  vehicle: Vehicle | null
  units: UnitSystem
  symbol: CurrencySymbol
  economyUnit: EconomyUnit
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-card">
      <span className="stat-card__label">{label}</span>
      <span className="stat-card__value">{value}</span>
    </div>
  )
}

export function StatCards({ stats, vehicle, units, symbol, economyUnit }: Props) {
  return (
    <div className="stats-grid">
      <StatCard
        label="Odometer"
        value={formatOdometer(
          stats.currentOdometerKm ?? vehicle?.starting_odometer_km ?? null,
          units,
        )}
      />
      <StatCard
        label="Distance"
        value={formatOdometer(stats.totalDistanceKm, units)}
      />
      <StatCard
        label="Fuel spend"
        value={formatMoney(stats.totalCost, symbol)}
      />
      <StatCard label="Fuel" value={formatVolume(stats.totalVolumeL, units)} />
      <StatCard
        label="Maintenance"
        value={formatMoney(stats.maintenanceCost, symbol)}
      />
      <StatCard
        label="Total spend"
        value={formatMoney(stats.combinedCost, symbol)}
      />
      <StatCard
        label="Avg economy"
        value={formatEconomy(stats.averageEconomyKmPerL, economyUnit)}
      />
      <StatCard
        label="Cost / distance"
        value={
          stats.combinedCostPerDistance !== null
            ? formatCostPerDistance(
                stats.combinedCost,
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
  )
}
