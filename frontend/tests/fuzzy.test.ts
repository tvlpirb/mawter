import { describe, expect, it } from 'vitest'

import { fuzzyScore } from '../src/fuzzy'

describe('fuzzyScore', () => {
  it('matches subsequences case-insensitively', () => {
    expect(fuzzyScore('brk', 'Brakes')).not.toBeNull()
    expect(fuzzyScore('OILFL', 'Oil filter')).not.toBeNull()
    expect(fuzzyScore('xyz', 'Brakes')).toBeNull()
  })

  it('prefers matches at the start of a word', () => {
    const oilChange = fuzzyScore('oil', 'Oil change')!
    const coilSpring = fuzzyScore('oil', 'Coil spring')!
    expect(oilChange).toBeGreaterThan(coilSpring)
  })

  it('treats an empty query as a match', () => {
    expect(fuzzyScore('  ', 'Anything')).toBe(0)
  })
})
