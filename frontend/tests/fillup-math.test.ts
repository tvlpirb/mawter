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

    expect(result.values.total).toBe('60')
    expect(result.derivedField).toBe('total')
  })

  it('derives price from volume and total', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '', total: '60' },
      'total',
      '60',
    )

    expect(result.values.price).toBe('1.5')
    expect(result.derivedField).toBe('price')
  })

  it('derives volume from price and total', () => {
    const result = deriveLinkedValues(
      { volume: '', price: '1.5', total: '60' },
      'price',
      '1.5',
    )

    expect(result.values.volume).toBe('40')
    expect(result.derivedField).toBe('volume')
  })

  it('clears the derived total when a source is cleared', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'price',
      '',
      'total',
    )

    expect(result.values).toEqual({ volume: '40', price: '', total: '' })
    expect(result.derivedField).toBeNull()
  })

  it('clears the derived price when total is cleared', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'total',
      '',
      'price',
    )

    expect(result.values).toEqual({ volume: '40', price: '', total: '' })
  })

  it('clears the derived volume when total is cleared, keeping the manual price', () => {
    const result = deriveLinkedValues(
      { volume: '142.86', price: '2.1', total: '300' },
      'total',
      '',
      'volume',
    )

    expect(result.values).toEqual({ volume: '', price: '2.1', total: '' })
    expect(result.derivedField).toBeNull()
  })

  it('clearing the derived field keeps its sources intact', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'total',
      '',
      'total',
    )

    expect(result.values).toEqual({ volume: '40', price: '1.5', total: '' })
  })

  it('clearing a field with no derived field leaves the others alone', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'volume',
      '',
      null,
    )

    expect(result.values).toEqual({ volume: '', price: '1.5', total: '60' })
  })

  it('leaves values alone when two others are already filled', () => {
    const result = deriveLinkedValues(
      { volume: '40', price: '1.5', total: '60' },
      'volume',
      '41',
    )

    expect(result.values).toEqual({ volume: '41', price: '1.5', total: '60' })
  })

  it('ignores non-numeric input', () => {
    const result = deriveLinkedValues(empty, 'volume', 'abc')

    expect(result.values).toEqual({ volume: 'abc', price: '', total: '' })
  })

  it('does not divide by zero', () => {
    const result = deriveLinkedValues(
      { volume: '0', price: '', total: '10' },
      'total',
      '10',
    )

    expect(result.values.price).toBe('')
  })

  it('keeps recomputing the derived field while a source is typed', () => {
    const first = deriveLinkedValues(
      { volume: '110', price: '', total: '' },
      'price',
      '2',
      null,
    )
    expect(first.values.total).toBe('220')
    expect(first.derivedField).toBe('total')

    const second = deriveLinkedValues(first.values, 'price', '2.1', first.derivedField)
    expect(second.values.total).toBe('231')
    expect(second.derivedField).toBe('total')
  })

  it('keeps recomputing after a backspace in the source', () => {
    const first = deriveLinkedValues(
      { volume: '110', price: '', total: '' },
      'price',
      '2.1',
      null,
    )
    const backspaced = deriveLinkedValues(first.values, 'price', '2', first.derivedField)
    expect(backspaced.values.total).toBe('220')

    const editedVolume = deriveLinkedValues(
      backspaced.values,
      'volume',
      '120',
      backspaced.derivedField,
    )
    expect(editedVolume.values.total).toBe('240')
  })

  it('stops deriving once the derived field is edited directly', () => {
    const first = deriveLinkedValues(
      { volume: '110', price: '', total: '' },
      'price',
      '2.1',
      null,
    )
    const overwritten = deriveLinkedValues(first.values, 'total', '300', first.derivedField)

    expect(overwritten.values.total).toBe('300')
    expect(overwritten.derivedField).toBeNull()
  })
})
