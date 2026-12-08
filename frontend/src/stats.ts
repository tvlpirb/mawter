import type { FillUp } from './api/fill-ups'
import type { Vehicle } from './api/vehicles'
import type { MaintenanceRecord } from './api/maintenance'
import { formatDateShort } from './dates'
import { convertKmPerL, deriveEconomies, type EconomyUnit } from './economy'
import { buildFillUpSummary, type FillUpSummary } from './fillup-log'
import {
  convertKilometersToDisplay,
  convertPricePerLiterToDisplay,
  type UnitSystem,
} from './units'

export type StatPoint = {
  fillUp: FillUp
  distanceKm: number | null
  economyKmPerL: number | null
  cost: number
  pricePerLiter: number
}

export type VehicleStats = FillUpSummary & {
  fillUpCount: number
  /** Total spend per kilometre, or null when no distance has been recorded. */
  costPerDistance: number | null
  /** Total spend per litre, or null when no fuel has been recorded. */
  averagePricePerLiter: number | null
  bestEconomyKmPerL: number | null
  worstEconomyKmPerL: number | null
  /** Total maintenance spend, in the app's currency units. */
  maintenanceCost: number
  /** Fuel plus maintenance spend. */
  combinedCost: number
  maintenanceCostPerDistance: number | null
  combinedCostPerDistance: number | null
  /** Per-fill-up points in chronological order, oldest first. */
  series: StatPoint[]
}

export type TrendPoint = {
  /** Source date (`YYYY-MM-DD…`), used to bucket points by period. */
  date?: string
  label: string
  value: number
}

/** How chart points are bucketed: one per fill-up, calendar week, or month. */
export type Granularity = 'fill' | 'week' | 'month'

export type AggregateMode = 'sum' | 'average'

function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) {
    return null
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

/** Monday-based week start for a date. */
function startOfWeek(date: Date): Date {
  const start = new Date(date)
  const offset = (start.getDay() + 6) % 7
  start.setDate(start.getDate() - offset)
  return start
}

function periodKey(date: string, granularity: 'week' | 'month'): string | null {
  const parsed = parseLocalDate(date)
  if (!parsed) {
    return null
  }
  if (granularity === 'month') {
    return date.slice(0, 7)
  }
  const week = startOfWeek(parsed)
  const month = String(week.getMonth() + 1).padStart(2, '0')
  const day = String(week.getDate()).padStart(2, '0')
  return `${week.getFullYear()}-${month}-${day}`
}

function periodLabel(key: string, granularity: 'week' | 'month'): string {
  const parsed = parseLocalDate(key)
  if (!parsed) {
    return key
  }
  if (granularity === 'month') {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      year: 'numeric',
    }).format(parsed)
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(parsed)
}

/**
 * Bucket points into weeks or months. `sum` totals the values (spend, distance)
 * while `average` averages them (price per litre). Points without a date are
 * passed through unchanged.
 */
export function aggregateSeries(
  points: TrendPoint[],
  granularity: Granularity,
  mode: AggregateMode = 'sum',
): TrendPoint[] {
  if (granularity === 'fill') {
    return points
  }

  const groups = new Map<string, { sum: number; count: number }>()
  const passthrough: TrendPoint[] = []
  for (const point of points) {
    const key = point.date ? periodKey(point.date, granularity) : null
    if (key === null) {
      passthrough.push(point)
      continue
    }
    const group = groups.get(key) ?? { sum: 0, count: 0 }
    group.sum += point.value
    group.count += 1
    groups.set(key, group)
  }

  const aggregated = Array.from(groups)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, group]) => ({
      date: key,
      label: periodLabel(key, granularity),
      value: mode === 'sum' ? group.sum : group.sum / group.count,
    }))

  return [...passthrough, ...aggregated]
}

export type StatSeries = {
  economy: TrendPoint[]
  spend: TrendPoint[]
  price: TrendPoint[]
  distance: TrendPoint[]
}

/** Chart series in the app's display units, oldest first. */
export function buildStatSeries(
  stats: VehicleStats,
  units: UnitSystem,
  economyUnit: EconomyUnit,
): StatSeries {
  const economy: TrendPoint[] = []
  const spend: TrendPoint[] = []
  const price: TrendPoint[] = []
  const distance: TrendPoint[] = []

  for (const point of stats.series) {
    const label = formatDateShort(point.fillUp.filled_at)
    const date = point.fillUp.filled_at
    if (point.economyKmPerL !== null) {
      economy.push({
        date,
        label,
        value: convertKmPerL(point.economyKmPerL, economyUnit),
      })
    }
    spend.push({ date, label, value: point.cost })
    price.push({
      date,
      label,
      value: convertPricePerLiterToDisplay(point.pricePerLiter, units),
    })
    if (point.distanceKm !== null) {
      distance.push({
        date,
        label,
        value: convertKilometersToDisplay(point.distanceKm, units),
      })
    }
  }

  return { economy, spend, price, distance }
}

/** Whole-vehicle totals, averages, and a chronological per-fill-up series. */
export function buildStats(
  fillUps: FillUp[],
  maintenance: MaintenanceRecord[] = [],
): VehicleStats {
  const summary = buildFillUpSummary(fillUps)
  const ordered = [...fillUps].sort((a, b) =>
    a.filled_at === b.filled_at
      ? a.odometer_km - b.odometer_km
      : a.filled_at < b.filled_at
        ? -1
        : 1,
  )
  const economies = deriveEconomies(fillUps)

  const series: StatPoint[] = []
  let previousOdometer: number | null = null
  for (const fillUp of ordered) {
    const distanceKm =
      previousOdometer === null ? null : fillUp.odometer_km - previousOdometer
    series.push({
      fillUp,
      distanceKm,
      economyKmPerL: economies.get(fillUp.id) ?? null,
      cost: fillUp.volume_l * fillUp.price_per_liter,
      pricePerLiter: fillUp.price_per_liter,
    })
    previousOdometer = fillUp.odometer_km
  }

  const economyValues = series
    .map((point) => point.economyKmPerL)
    .filter((value): value is number => value !== null)

  const maintenanceCost = maintenance.reduce(
    (sum, record) => sum + (record.cost ?? 0),
    0,
  )
  const combinedCost = summary.totalCost + maintenanceCost

  return {
    ...summary,
    fillUpCount: fillUps.length,
    costPerDistance:
      summary.totalDistanceKm > 0 ? summary.totalCost / summary.totalDistanceKm : null,
    averagePricePerLiter:
      summary.totalVolumeL > 0 ? summary.totalCost / summary.totalVolumeL : null,
    bestEconomyKmPerL:
      economyValues.length > 0 ? Math.max(...economyValues) : null,
    worstEconomyKmPerL:
      economyValues.length > 0 ? Math.min(...economyValues) : null,
    maintenanceCost,
    combinedCost,
    maintenanceCostPerDistance:
      summary.totalDistanceKm > 0 ? maintenanceCost / summary.totalDistanceKm : null,
    combinedCostPerDistance:
      summary.totalDistanceKm > 0 ? combinedCost / summary.totalDistanceKm : null,
    series,
  }
}

/** Maintenance spend points in chronological order, for period charts. */
export function buildMaintenanceSeries(
  maintenance: MaintenanceRecord[],
): TrendPoint[] {
  return [...maintenance]
    .filter((record) => record.cost !== null)
    .sort((a, b) => (a.performed_at < b.performed_at ? -1 : 1))
    .map((record) => ({
      date: record.performed_at,
      label: formatDateShort(record.performed_at),
      value: record.cost as number,
    }))
}

export type FleetVehicle = {
  vehicle: Vehicle
  fuelCost: number
  maintenanceCost: number
  totalCost: number
  totalVolumeL: number
  totalDistanceKm: number
}

export type FleetStats = {
  vehicleCount: number
  fillUpCount: number
  fuelCost: number
  maintenanceCost: number
  totalCost: number
  totalVolumeL: number
  totalDistanceKm: number
  averageEconomyKmPerL: number | null
  costPerDistance: number | null
  averagePricePerLiter: number | null
  perVehicle: FleetVehicle[]
}

/** Aggregate totals and averages across a fleet of vehicles. */
export function buildFleetStats(
  entries: {
    vehicle: Vehicle
    fillUps: FillUp[]
    maintenance?: MaintenanceRecord[]
  }[],
): FleetStats {
  const perVehicle: FleetVehicle[] = entries.map(
    ({ vehicle, fillUps, maintenance = [] }) => {
      const stats = buildStats(fillUps, maintenance)
      return {
        vehicle,
        fuelCost: stats.totalCost,
        maintenanceCost: stats.maintenanceCost,
        totalCost: stats.combinedCost,
        totalVolumeL: stats.totalVolumeL,
        totalDistanceKm: stats.totalDistanceKm,
      }
    },
  )

  const fuelCost = perVehicle.reduce((sum, v) => sum + v.fuelCost, 0)
  const maintenanceCost = perVehicle.reduce((sum, v) => sum + v.maintenanceCost, 0)
  const totalCost = fuelCost + maintenanceCost
  const totalVolumeL = perVehicle.reduce((sum, v) => sum + v.totalVolumeL, 0)
  const totalDistanceKm = perVehicle.reduce((sum, v) => sum + v.totalDistanceKm, 0)
  const fillUpCount = entries.reduce((sum, entry) => sum + entry.fillUps.length, 0)

  return {
    vehicleCount: entries.length,
    fillUpCount,
    fuelCost,
    maintenanceCost,
    totalCost,
    totalVolumeL,
    totalDistanceKm,
    averageEconomyKmPerL:
      totalVolumeL > 0 ? totalDistanceKm / totalVolumeL : null,
    costPerDistance: totalDistanceKm > 0 ? totalCost / totalDistanceKm : null,
    averagePricePerLiter: totalVolumeL > 0 ? totalCost / totalVolumeL : null,
    perVehicle: [...perVehicle].sort((a, b) => b.totalCost - a.totalCost),
  }
}
