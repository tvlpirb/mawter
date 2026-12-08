import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import {
  convertDisplayToKilometers,
  convertDisplayToLiters,
  convertKilometersToDisplay,
  convertLitersToDisplay,
  convertPricePerLiterToDisplay,
  convertPricePerUnitToLiter,
} from '../src/units'

const unit = fc.constantFrom('metric' as const, 'imperial' as const)
const positive = fc.double({
  min: 0,
  max: 1_000_000,
  noNaN: true,
  noDefaultInfinity: true,
})

function relativelyClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b))
}

describe('unit conversion properties', () => {
  it('round-trips distance in both unit systems', () => {
    fc.assert(
      fc.property(positive, unit, (value, units) => {
        const roundTrip = convertDisplayToKilometers(
          convertKilometersToDisplay(value, units),
          units,
        )
        return relativelyClose(roundTrip, value)
      }),
    )
  })

  it('round-trips volume in both unit systems', () => {
    fc.assert(
      fc.property(positive, unit, (value, units) => {
        const roundTrip = convertDisplayToLiters(
          convertLitersToDisplay(value, units),
          units,
        )
        return relativelyClose(roundTrip, value)
      }),
    )
  })

  it('round-trips price per unit in both unit systems', () => {
    fc.assert(
      fc.property(positive, unit, (value, units) => {
        const roundTrip = convertPricePerLiterToDisplay(
          convertPricePerUnitToLiter(value, units),
          units,
        )
        return relativelyClose(roundTrip, value)
      }),
    )
  })

  it('keeps zero at zero', () => {
    fc.assert(
      fc.property(unit, (units) => {
        expect(convertKilometersToDisplay(0, units)).toBe(0)
        expect(convertLitersToDisplay(0, units)).toBe(0)
        expect(convertPricePerLiterToDisplay(0, units)).toBe(0)
      }),
    )
  })

  it('is monotonic for distance', () => {
    fc.assert(
      fc.property(positive, positive, unit, (a, b, units) => {
        const [low, high] = a <= b ? [a, b] : [b, a]
        expect(convertKilometersToDisplay(low, units)).toBeLessThanOrEqual(
          convertKilometersToDisplay(high, units),
        )
      }),
    )
  })
})
