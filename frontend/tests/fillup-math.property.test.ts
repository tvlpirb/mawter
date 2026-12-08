import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { deriveLinkedValues, type LinkedField } from '../src/fillup-math'

const volume = fc
  .double({ min: 0.01, max: 500, noNaN: true, noDefaultInfinity: true })
  .map((value) => (Math.round(value * 100) / 100).toFixed(2))
const price = fc
  .double({ min: 0.01, max: 20, noNaN: true, noDefaultInfinity: true })
  .map((value) => (Math.round(value * 1000) / 1000).toFixed(3))

function numeric(value: string): number {
  return Number(value)
}

describe('fill-up linked field properties', () => {
  it('derives a total consistent with volume × price', () => {
    fc.assert(
      fc.property(volume, price, (v, p) => {
        const result = deriveLinkedValues(
          { volume: v, price: p, total: '' },
          'price',
          p,
        )
        if (result.derivedField !== 'total' || result.values.total === '') {
          return false
        }
        const total = numeric(result.values.total)
        return Math.abs(total - numeric(v) * numeric(p)) <= 0.005 + 1e-9
      }),
    )
  })

  it('derives a price consistent with total ÷ volume', () => {
    fc.assert(
      fc.property(volume, volume, (v, t) => {
        const result = deriveLinkedValues(
          { volume: v, price: '', total: t },
          'total',
          t,
        )
        if (result.derivedField !== 'price' || result.values.price === '') {
          return false
        }
        const error =
          Math.abs(numeric(result.values.price) * numeric(v) - numeric(t))
        return error <= 0.0005 * numeric(v) + 1e-9
      }),
    )
  })

  it('clears the derived field when a source is cleared', () => {
    fc.assert(
      fc.property(volume, price, (v, p) => {
        const result = deriveLinkedValues(
          { volume: v, price: p, total: '60' },
          'price',
          '',
          'total',
        )
        expect(result.values.total).toBe('')
        expect(result.values.volume).toBe(v)
        expect(result.derivedField).toBeNull()
      }),
    )
  })

  it('keeps sources when the derived field is cleared', () => {
    fc.assert(
      fc.property(volume, price, (v, p) => {
        const result = deriveLinkedValues(
          { volume: v, price: p, total: '60' },
          'total',
          '',
          'total',
        )
        expect(result.values).toEqual({ volume: v, price: p, total: '' })
      }),
    )
  })

  it('never produces NaN or Infinity for numeric input', () => {
    fc.assert(
      fc.property(
        volume,
        price,
        fc.constantFrom<LinkedField>('volume', 'price', 'total'),
        (v, p, edited) => {
          const result = deriveLinkedValues(
            { volume: '', price: '', total: '' },
            edited,
            edited === 'volume' ? v : edited === 'price' ? p : '100',
          )
          for (const value of Object.values(result.values)) {
            expect(value).not.toMatch(/NaN|Infinity/)
          }
        },
      ),
    )
  })

  it('is idempotent when re-deriving the same source value', () => {
    fc.assert(
      fc.property(volume, price, (v, p) => {
        const first = deriveLinkedValues(
          { volume: v, price: p, total: '' },
          'price',
          p,
        )
        const second = deriveLinkedValues(
          first.values,
          'price',
          p,
          first.derivedField,
        )
        expect(second.values).toEqual(first.values)
      }),
    )
  })
})
