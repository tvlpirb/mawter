import type { FillUp } from './api/fill-ups'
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
  /** Per-fill-up points in chronological order, oldest first. */
  series: StatPoint[]
}

export type TrendPoint = {
  label: string
  value: number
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
    if (point.economyKmPerL !== null) {
      economy.push({
        label,
        value: convertKmPerL(point.economyKmPerL, economyUnit),
      })
    }
    spend.push({ label, value: point.cost })
    price.push({
      label,
      value: convertPricePerLiterToDisplay(point.pricePerLiter, units),
    })
    distance.push({
      label,
      value: convertKilometersToDisplay(point.fillUp.odometer_km, units),
    })
  }

  return { economy, spend, price, distance }
}

/** Whole-vehicle totals, averages, and a chronological per-fill-up series. */
export function buildStats(fillUps: FillUp[]): VehicleStats {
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
    series,
  }
}
