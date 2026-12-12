import type { FillUp } from './api/fill-ups'
import type { Vehicle } from './api/vehicles'
import type { MaintenanceRecord } from './api/maintenance'
import { formatDateShort, todayISO } from './dates'
import { convertKmPerL, deriveEconomies, type EconomyUnit } from './economy'
import {
  averageEconomyKmPerL,
  type FillUpSummary,
} from './fillup-log'
import { isDateInSpan, type DateSpan } from './time-range'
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

/**
 * Whole-vehicle totals, averages, and a chronological per-fill-up series.
 * `span` scopes the totals and returned series but keeps deriving distance and
 * economy from the full log, so the first in-window fill-up still carries the
 * segment from its predecessor.
 */
export function buildStats(
  fillUps: FillUp[],
  maintenance: MaintenanceRecord[] = [],
  span?: DateSpan,
): VehicleStats {
  const ordered = [...fillUps].sort((a, b) =>
    a.filled_at === b.filled_at
      ? a.odometer_km - b.odometer_km
      : a.filled_at < b.filled_at
        ? -1
        : 1,
  )
  const economies = deriveEconomies(fillUps)

  const allSeries: StatPoint[] = []
  let previousOdometer: number | null = null
  for (const fillUp of ordered) {
    const distanceKm =
      previousOdometer === null ? null : fillUp.odometer_km - previousOdometer
    allSeries.push({
      fillUp,
      distanceKm,
      economyKmPerL: economies.get(fillUp.id) ?? null,
      cost: fillUp.volume_l * fillUp.price_per_liter,
      pricePerLiter: fillUp.price_per_liter,
    })
    previousOdometer = fillUp.odometer_km
  }

  const series = span
    ? allSeries.filter((point) =>
        isDateInSpan(point.fillUp.filled_at, span),
      )
    : allSeries
  const scopedMaintenance = span
    ? maintenance.filter((record) =>
        isDateInSpan(record.performed_at, span),
      )
    : maintenance

  const totalDistanceKm = series.reduce(
    (sum, point) => sum + (point.distanceKm ?? 0),
    0,
  )
  const totalVolumeL = series.reduce(
    (sum, point) => sum + point.fillUp.volume_l,
    0,
  )
  const totalCost = series.reduce((sum, point) => sum + point.cost, 0)
  const maintenanceCost = scopedMaintenance.reduce(
    (sum, record) => sum + (record.cost ?? 0),
    0,
  )
  const combinedCost = totalCost + maintenanceCost
  const economyValues = series
    .map((point) => point.economyKmPerL)
    .filter((value): value is number => value !== null)
  const newest = allSeries[allSeries.length - 1] ?? null

  return {
    currentOdometerKm: newest?.fillUp.odometer_km ?? null,
    totalDistanceKm,
    totalVolumeL,
    totalCost,
    averageEconomyKmPerL: averageEconomyKmPerL(series),
    lastFilledAt: newest?.fillUp.filled_at ?? null,
    fillUpCount: series.length,
    costPerDistance:
      totalDistanceKm > 0 ? totalCost / totalDistanceKm : null,
    averagePricePerLiter:
      totalVolumeL > 0 ? totalCost / totalVolumeL : null,
    bestEconomyKmPerL:
      economyValues.length > 0 ? Math.max(...economyValues) : null,
    worstEconomyKmPerL:
      economyValues.length > 0 ? Math.min(...economyValues) : null,
    maintenanceCost,
    combinedCost,
    maintenanceCostPerDistance:
      totalDistanceKm > 0 ? maintenanceCost / totalDistanceKm : null,
    combinedCostPerDistance:
      totalDistanceKm > 0 ? combinedCost / totalDistanceKm : null,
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
    averagePricePerLiter: totalVolumeL > 0 ? fuelCost / totalVolumeL : null,
    perVehicle: [...perVehicle].sort((a, b) => b.totalCost - a.totalCost),
  }
}

export type FleetMonth = {
  /** Calendar month key, `YYYY-MM`. */
  key: string
  label: string
  fillUpCount: number
  fuelCost: number
  maintenanceCost: number
  totalCost: number
  volumeL: number
  distanceKm: number
  economyKmPerL: number | null
}

export type FleetBreakdown = FleetStats & {
  /** One row per month in the window, including months with no activity. */
  months: FleetMonth[]
}

export type FleetBreakdownEntry = {
  vehicle: Vehicle
  fillUps: FillUp[]
  maintenance?: MaintenanceRecord[]
}

type FleetMonthBucket = Omit<FleetMonth, 'label' | 'totalCost' | 'economyKmPerL'>

function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number)
  if (!year || !month) {
    return key
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1))
}

function nextMonthKey(key: string): string {
  const [year, month] = key.split('-').map(Number)
  if (!year || !month) {
    return key
  }
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, '0')}`
}

/** Every month key from `start` to `end`, inclusive. Empty when reversed. */
export function monthKeysBetween(start: string, end: string): string[] {
  const keys: string[] = []
  let current = start
  while (current <= end) {
    keys.push(current)
    const next = nextMonthKey(current)
    if (next === current || keys.length > 240) {
      break
    }
    current = next
  }
  return keys
}

/**
 * Fleet totals and a monthly breakdown for one inclusive date window.
 *
 * Distance is derived from each vehicle's full fill-up log before the window
 * is applied, so the first fill-up inside the window still carries the
 * distance driven since its predecessor. Months without activity are included
 * as zero rows so a bounded window reads as a continuous timeline.
 */
export function buildFleetBreakdown(
  entries: FleetBreakdownEntry[],
  span: DateSpan,
  today: string = todayISO(),
): FleetBreakdown {
  const buckets = new Map<string, FleetMonthBucket>()
  const perVehicle: FleetVehicle[] = []

  const ensureMonth = (key: string): FleetMonthBucket => {
    const existing = buckets.get(key)
    if (existing) {
      return existing
    }
    const created: FleetMonthBucket = {
      key,
      fillUpCount: 0,
      fuelCost: 0,
      maintenanceCost: 0,
      volumeL: 0,
      distanceKm: 0,
    }
    buckets.set(key, created)
    return created
  }

  for (const entry of entries) {
    const series = buildStats(entry.fillUps).series
    let fuelCost = 0
    let maintenanceCost = 0
    let totalVolumeL = 0
    let totalDistanceKm = 0

    for (const point of series) {
      const filledAt = point.fillUp.filled_at
      if (!isDateInSpan(filledAt, span)) {
        continue
      }
      const month = ensureMonth(filledAt.slice(0, 7))
      month.fillUpCount += 1
      month.fuelCost += point.cost
      month.volumeL += point.fillUp.volume_l
      fuelCost += point.cost
      totalVolumeL += point.fillUp.volume_l
      if (point.distanceKm !== null) {
        month.distanceKm += point.distanceKm
        totalDistanceKm += point.distanceKm
      }
    }

    for (const record of entry.maintenance ?? []) {
      if (record.cost === null || !isDateInSpan(record.performed_at, span)) {
        continue
      }
      const month = ensureMonth(record.performed_at.slice(0, 7))
      month.maintenanceCost += record.cost
      maintenanceCost += record.cost
    }

    perVehicle.push({
      vehicle: entry.vehicle,
      fuelCost,
      maintenanceCost,
      totalCost: fuelCost + maintenanceCost,
      totalVolumeL,
      totalDistanceKm,
    })
  }

  const activeKeys = Array.from(buckets.keys()).sort()
  const startKey =
    span.from !== null ? span.from.slice(0, 7) : (activeKeys[0] ?? null)
  let endKey =
    span.to !== null
      ? span.to.slice(0, 7)
      : (activeKeys[activeKeys.length - 1] ?? null)

  // An open-ended window that starts in the past runs through the current
  // month; all-time stops at the last month with activity.
  if (startKey !== null && span.from !== null && span.to === null) {
    const currentKey = today.slice(0, 7)
    if (endKey === null || currentKey > endKey) {
      endKey = currentKey
    }
  }

  if (startKey !== null && endKey !== null && startKey <= endKey) {
    for (const key of monthKeysBetween(startKey, endKey)) {
      ensureMonth(key)
    }
  }

  const months: FleetMonth[] = Array.from(buckets.values())
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map((month) => {
      const totalCost = month.fuelCost + month.maintenanceCost
      return {
        ...month,
        label: monthLabel(month.key),
        totalCost,
        economyKmPerL:
          month.volumeL > 0 && month.distanceKm > 0
            ? month.distanceKm / month.volumeL
            : null,
      }
    })

  const fuelCost = perVehicle.reduce((sum, vehicle) => sum + vehicle.fuelCost, 0)
  const maintenanceCost = perVehicle.reduce(
    (sum, vehicle) => sum + vehicle.maintenanceCost,
    0,
  )
  const totalCost = fuelCost + maintenanceCost
  const totalVolumeL = perVehicle.reduce(
    (sum, vehicle) => sum + vehicle.totalVolumeL,
    0,
  )
  const totalDistanceKm = perVehicle.reduce(
    (sum, vehicle) => sum + vehicle.totalDistanceKm,
    0,
  )

  return {
    vehicleCount: entries.length,
    fillUpCount: months.reduce((sum, month) => sum + month.fillUpCount, 0),
    fuelCost,
    maintenanceCost,
    totalCost,
    totalVolumeL,
    totalDistanceKm,
    averageEconomyKmPerL:
      totalVolumeL > 0 ? totalDistanceKm / totalVolumeL : null,
    costPerDistance: totalDistanceKm > 0 ? totalCost / totalDistanceKm : null,
    averagePricePerLiter: totalVolumeL > 0 ? fuelCost / totalVolumeL : null,
    perVehicle: [...perVehicle].sort((a, b) => b.totalCost - a.totalCost),
    months,
  }
}
