import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { aggregateSeries } from '../src/stats'

function isoDay(offset: number): string {
  return new Date(Date.UTC(2024, 0, 1) + offset * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

const point = fc.record({
  date: fc.integer({ min: 0, max: 1000 }).map(isoDay),
  label: fc.constant(''),
  value: fc.double({ min: 0, max: 10_000, noNaN: true, noDefaultInfinity: true }),
})

const points = fc.array(point, { maxLength: 50 })

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function closeTo(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))
}

describe('aggregateSeries properties', () => {
  it('preserves the total when summing by month', () => {
    fc.assert(
      fc.property(points, (source) => {
        const result = aggregateSeries(source, 'month', 'sum')
        expect(
          closeTo(
            sum(result.map((item) => item.value)),
            sum(source.map((item) => item.value)),
          ),
        ).toBe(true)
      }),
    )
  })

  it('preserves the total when summing by week', () => {
    fc.assert(
      fc.property(points, (source) => {
        const result = aggregateSeries(source, 'week', 'sum')
        expect(
          closeTo(
            sum(result.map((item) => item.value)),
            sum(source.map((item) => item.value)),
          ),
        ).toBe(true)
      }),
    )
  })

  it('keeps averages within the source range', () => {
    fc.assert(
      fc.property(points, (source) => {
        if (source.length === 0) {
          return
        }
        const min = Math.min(...source.map((item) => item.value))
        const max = Math.max(...source.map((item) => item.value))
        for (const item of aggregateSeries(source, 'month', 'average')) {
          expect(item.value).toBeGreaterThanOrEqual(min - 1e-9)
          expect(item.value).toBeLessThanOrEqual(max + 1e-9)
        }
      }),
    )
  })

  it('returns buckets in chronological order', () => {
    fc.assert(
      fc.property(points, (source) => {
        const dates = aggregateSeries(source, 'month', 'sum')
          .map((item) => item.date ?? '')
          .filter(Boolean)
        expect(dates).toEqual([...dates].sort())
      }),
    )
  })

  it('passes through points without a date', () => {
    fc.assert(
      fc.property(points, fc.integer({ min: 0, max: 100 }), (source, value) => {
        const result = aggregateSeries(
          [...source, { label: 'undated', value }],
          'month',
          'sum',
        )
        expect(result.some((item) => item.label === 'undated')).toBe(true)
      }),
    )
  })
})
