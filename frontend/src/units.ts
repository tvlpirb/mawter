import { currencyPrefix } from './currency'

export type UnitSystem = 'metric' | 'imperial'
const STORAGE_KEY = 'odojournal.units'
const KILOMETERS_PER_MILE = 1.609344

/** Read the app-wide unit preference (metric when unset or unavailable). */
export function loadUnitSystem(): UnitSystem {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'imperial'
      ? 'imperial'
      : 'metric'
  } catch {
    return 'metric'
  }
}

/** Persist the app-wide unit preference. */
export function saveUnitSystem(units: UnitSystem): void {
  try {
    localStorage.setItem(STORAGE_KEY, units)
  } catch {
    // A blocked storage API should not break the app.
  }
}

export function convertKilometersToDisplay(
  kilometers: number,
  units: UnitSystem,
): number {
  return units === 'metric' ? kilometers : kilometers / KILOMETERS_PER_MILE
}

export function convertDisplayToKilometers(
  value: number,
  units: UnitSystem,
): number {
  return units === 'metric' ? value : value * KILOMETERS_PER_MILE
}

export function odometerUnitLabel(units: UnitSystem): string {
  return units === 'metric' ? 'km' : 'mi'
}

/** Format a number for a dense table cell (no unit). */
export function formatNumber(
  value: number,
  maximumFractionDigits = 1,
): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(value)
}

/** Format a canonical kilometer value for display. */
export function formatOdometer(
  kilometers: number | null,
  units: UnitSystem,
): string {
  if (kilometers === null) {
    return '—'
  }
  const value = convertKilometersToDisplay(kilometers, units)
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 1,
  }).format(value)
  return `${formatted} ${odometerUnitLabel(units)}`
}

/** Convert a canonical kilometer value to an editable input string. */
export function odometerToInput(
  kilometers: number | null,
  units: UnitSystem,
): string {
  if (kilometers === null) {
    return ''
  }
  const value = convertKilometersToDisplay(kilometers, units)
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

const LITERS_PER_GALLON = 3.785411784

export function volumeUnitLabel(units: UnitSystem): string {
  return units === 'metric' ? 'l' : 'gal'
}

export function convertLitersToDisplay(
  liters: number,
  units: UnitSystem,
): number {
  return units === 'metric' ? liters : liters / LITERS_PER_GALLON
}

export function convertDisplayToLiters(
  value: number,
  units: UnitSystem,
): number {
  return units === 'metric' ? value : value * LITERS_PER_GALLON
}

/** Format a canonical liter value for display. */
export function formatVolume(liters: number, units: UnitSystem): string {
  const value = convertLitersToDisplay(liters, units)
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 2,
  }).format(value)
  return `${formatted} ${volumeUnitLabel(units)}`
}

/** Convert a canonical liter value to an editable input string. */
export function volumeToInput(liters: number, units: UnitSystem): string {
  const value = convertLitersToDisplay(liters, units)
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/\.?0+$/, '')
}

/** Convert a canonical price-per-liter to a price per display volume unit. */
export function convertPricePerLiterToDisplay(
  pricePerLiter: number,
  units: UnitSystem,
): number {
  return units === 'metric' ? pricePerLiter : pricePerLiter * LITERS_PER_GALLON
}

/** Convert a price per display volume unit back to canonical price-per-liter. */
export function convertPricePerUnitToLiter(
  pricePerUnit: number,
  units: UnitSystem,
): number {
  return units === 'metric' ? pricePerUnit : pricePerUnit / LITERS_PER_GALLON
}

/** Format cost per distance, e.g. "﷼0.126/km" or "﷼0.126/mi". */
export function formatCostPerDistance(
  cost: number,
  distanceKm: number,
  units: UnitSystem,
  symbol: string,
): string {
  const perDisplay = cost / convertKilometersToDisplay(distanceKm, units)
  return `${currencyPrefix(symbol)}${perDisplay.toFixed(3)}/${odometerUnitLabel(units)}`
}
