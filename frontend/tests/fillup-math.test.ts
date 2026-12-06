import { describe, expect, it } from 'vitest'

import { deriveLinkedValues, type LinkedValues } from '../src/fillup-math'

const empty: LinkedValues = { volume: '', price: '', total: '' }

describe('deriveLinkedValues', () => {
  it('derives total from volume and price', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '' },
      'price',
      '1.5',
    )

    expect(result.total).toBe('60')
  })

  it('derives price from volume and total', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '', total: '60' },
      'total',
      '60',
    )

    expect(result.price).toBe('1.5')
  })

  it('derives volume from price and total', () => {
    const result = deriveLinkedValues(
      { volume: '', price: '1.5', total: '60' },
      'price',
      '1.5',
    )

    expect(result.volume).toBe('40')
  })

  it('clears total when volume is cleared', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'volume',
      '',
    )

    expect(result).toEqual({ volume: '', price: '1.5', total: '' })
  })

  it('clears total when price is cleared', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'price',
      '',
    )

    expect(result).toEqual({ volume: '40', price: '', total: '' })
  })

  it('clears price when total is cleared', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'total',
      '',
    )

    expect(result).toEqual({ volume: '40', price: '', total: '' })
  })

  it('leaves values alone when two others are already filled', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'volume',
      '41',
    )

    expect(result).toEqual({ volume: '41', price: '1.5', total: '60' })
  })

  it('ignores non-numeric input', () => {
    const result = deriveLinkedValues(empty, 'volume', 'abc')

    expect(result).toEqual({ volume: 'abc', price: '', total: '' })
  })

  it('does not divide by zero', () => {
    const result = deriveLinkedValues(
      { volume: '0', price: '', total: '10' },
      'total',
      '10',
    )

    expect(result.price).toBe('')
  })
})
