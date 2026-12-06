import { describe, expect, it } from 'vitest'

import {
  convertDisplayToLiters,
  convertLitersToDisplay,
  formatVolume,
  volumeToInput,
  volumeUnitLabel,
} from '../src/units'

describe('volume conversion', () => {
  it('keeps liters in metric', () => {
    expect(convertLitersToDisplay(40, 'metric')).toBe(40)
    expect(convertDisplayToLiters(40, 'metric')).toBe(40)
    expect(volumeUnitLabel('metric')).toBe('l')
  })

  it('converts liters and gallons', () => {
    expect(convertLitersToDisplay(3.785411784, 'imperial')).toBeCloseTo(1, 4)
    expect(convertDisplayToLiters(1, 'imperial')).toBeCloseTo(3.785411784, 4)
    expect(volumeUnitLabel('imperial')).toBe('gal')
  })

  it('formats volumes for display', () => {
    expect(formatVolume(40, 'metric')).toContain('l')
    expect(formatVolume(3.785411784, 'imperial')).toContain('gal')
  })

  it('builds editable input strings', () => {
    expect(volumeToInput(40, 'metric')).toBe('40')
    expect(volumeToInput(40.5, 'metric')).toBe('40.5')
    expect(volumeToInput(3.785411784, 'imperial')).toBe('1')
  })
})
