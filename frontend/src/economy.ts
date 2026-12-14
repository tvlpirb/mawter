import type { FillUp } from './api/fill-ups'
import type { UnitSystem } from './units'

export type EconomyUnit = 'l_per_100km' | 'km_per_l' | 'mpg'

const STORAGE_KEY = 'odojournal.economyUnit'
const KILOMETERS_PER_LITER_TO_MPG = 2.35214583

const ECONOMY_UNITS: readonly EconomyUnit[] = ['l_per_100km', 'km_per_l', 'mpg']

export function isEconomyUnit(value: unknown): value is EconomyUnit {
  return typeof value === 'string' && (ECONOMY_UNITS as string[]).includes(value)
}

export function defaultEconomyUnit(units: UnitSystem): EconomyUnit {
  return units === 'imperial' ? 'mpg' : 'l_per_100km'
}

export function loadEconomyUnit(units: UnitSystem): EconomyUnit {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (isEconomyUnit(stored)) {
      return stored
    }
  } catch {
    // Fall through to the default.
  }
  return defaultEconomyUnit(units)
}

export function saveEconomyUnit(unit: EconomyUnit): void {
  try {
    localStorage.setItem(STORAGE_KEY, unit)
  } catch {
    // A blocked storage API should not break the app.
  }
}

export function economyUnitLabel(unit: EconomyUnit): string {
  switch (unit) {
    case 'l_per_100km':
      return 'l/100km'
    case 'km_per_l':
      return 'km/l'
    case 'mpg':
      return 'mpg'
  }
}

/** Convert a canonical km/L economy to the display value in the given unit. */
export function convertKmPerL(kmPerLiter: number, unit: EconomyUnit): number {
  switch (unit) {
    case 'km_per_l':
      return kmPerLiter
    case 'l_per_100km':
      return 100 / kmPerLiter
    case 'mpg':
      return kmPerLiter * KILOMETERS_PER_LITER_TO_MPG
  }
}

export function formatEconomy(
  kmPerLiter: number | null,
  unit: EconomyUnit,
): string {
  if (kmPerLiter === null) {
    return '—'
  }
  const value = convertKmPerL(kmPerLiter, unit)
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 1,
  }).format(value)
  return `${formatted} ${economyUnitLabel(unit)}`
}

/** Format just the economy number (the unit is shown in the column header). */
export function formatEconomyValue(
  kmPerLiter: number,
  unit: EconomyUnit,
): string {
  const value = convertKmPerL(kmPerLiter, unit)
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 1,
  }).format(value)
}

/**
 * Compute per-fill economy in canonical km/L.
 *
 * Economy is shown only for full-tank entries: distance from the previous full
 * entry divided by the total volume since then (including partial fills).
 * Partial entries and the first full entry map to ``null``.
 */
export function deriveEconomies(
  fillUps: FillUp[],
): Map<string, number | null> {
  const ordered = [...fillUps].sort((a, b) =>
    a.filled_at === b.filled_at
      ? a.odometer_km - b.odometer_km
      : a.filled_at < b.filled_at
        ? -1
        : 1,
  )

  const result = new Map<string, number | null>()
  let lastFullOdometer: number | null = null
  let volumeSinceLastFull = 0

  for (const entry of ordered) {
    volumeSinceLastFull += entry.volume_l

    if (entry.is_partial) {
      result.set(entry.id, null)
      continue
    }

    let economy: number | null = null
    if (lastFullOdometer !== null && entry.odometer_km > lastFullOdometer) {
      economy = (entry.odometer_km - lastFullOdometer) / volumeSinceLastFull
    }
    result.set(entry.id, economy)

    lastFullOdometer = entry.odometer_km
    volumeSinceLastFull = 0
  }

  return result
}
