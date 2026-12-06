import type { FillUp } from './api/fill-ups'
import { formatMonthYear } from './dates'
import { deriveEconomies } from './economy'

export type FillUpLogEntry = {
  fillUp: FillUp
  distanceKm: number | null
  economyKmPerL: number | null
}

export type FillUpMonth = {
  key: string
  label: string
  totalDistanceKm: number
  totalVolumeL: number
  totalCost: number
  entries: FillUpLogEntry[]
}

/**
 * Build a month-grouped mileage log from fill-ups.
 *
 * Entries are ordered oldest-to-newest internally so "distance driven" is the
 * odometer delta from the previous entry; months and entries are then returned
 * newest-first. Economy reuses the same full-tank derivation as the list.
 */
export function buildFillUpLog(fillUps: FillUp[]): FillUpMonth[] {
  const ordered = [...fillUps].sort((a, b) =>
    a.filled_at === b.filled_at
      ? a.odometer_km - b.odometer_km
      : a.filled_at < b.filled_at
        ? -1
        : 1,
  )
  const economies = deriveEconomies(fillUps)

  const entries: FillUpLogEntry[] = []
  let previousOdometer: number | null = null
  for (const fillUp of ordered) {
    const distanceKm =
      previousOdometer === null ? null : fillUp.odometer_km - previousOdometer
    entries.push({
      fillUp,
      distanceKm,
      economyKmPerL: economies.get(fillUp.id) ?? null,
    })
    previousOdometer = fillUp.odometer_km
  }

  const byMonth = new Map<string, FillUpLogEntry[]>()
  for (const entry of entries) {
    const key = entry.fillUp.filled_at.slice(0, 7)
    const list = byMonth.get(key) ?? []
    list.push(entry)
    byMonth.set(key, list)
  }

  return Array.from(byMonth)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, list]) => ({
      key,
      label: formatMonthYear(`${key}-01`),
      totalDistanceKm: list.reduce(
        (sum: number, entry: FillUpLogEntry) => sum + (entry.distanceKm ?? 0),
        0,
      ),
      totalVolumeL: list.reduce(
        (sum: number, entry: FillUpLogEntry) => sum + entry.fillUp.volume_l,
        0,
      ),
      totalCost: list.reduce(
        (sum: number, entry: FillUpLogEntry) =>
          sum + entry.fillUp.volume_l * entry.fillUp.price_per_liter,
        0,
      ),
      entries: [...list].reverse(),
    }))
}
