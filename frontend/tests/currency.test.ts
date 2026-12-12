import { describe, expect, it } from 'vitest'

import {
  currencyPrefix,
  formatMoney,
  formatPricePerUnit,
} from '../src/currency'
import { formatCostPerDistance } from '../src/units'

describe('currency formatting', () => {
  it('keeps the QAR sign before the amount in LTR text', () => {
    expect(currencyPrefix('﷼')).toBe('﷼‎')
    expect(formatMoney(240.64, '﷼')).toBe('﷼‎240.64')
    expect(formatPricePerUnit(1.5, '﷼')).toBe('﷼‎1.5')
    expect(formatCostPerDistance(10, 100, 'metric', '﷼')).toBe(
      '﷼‎0.100/km',
    )
  })

  it('leaves LTR currency symbols unchanged', () => {
    expect(currencyPrefix('$')).toBe('$')
    expect(formatMoney(240.64, '$')).toBe('$240.64')
  })
})
