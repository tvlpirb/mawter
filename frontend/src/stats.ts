import type { FillUp } from './api/fill-ups'
import { deriveEconomies } from './economy'
import { buildFillUpSummary, type FillUpSummary } from './fillup-log'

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
