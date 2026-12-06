import { afterEach, describe, expect, it } from 'vitest'

import {
  convertDisplayToKilometers,
  convertKilometersToDisplay,
  formatOdometer,
  loadUnitSystem,
  odometerToInput,
  odometerUnitLabel,
  saveUnitSystem,
} from '../src/units'

afterEach(() => {
  localStorage.clear()
})

describe('unit conversion', () => {
  it('treats metric values as canonical', () => {
    expect(convertKilometersToDisplay(120, 'metric')).toBe(120)
    expect(convertDisplayToKilometers(120, 'metric')).toBe(120)
    expect(odometerUnitLabel('metric')).toBe('km')
  })

  it('converts miles and kilometers', () => {
    expect(convertKilometersToDisplay(160.9344, 'imperial')).toBeCloseTo(100, 4)
    expect(convertDisplayToKilometers(100, 'imperial')).toBeCloseTo(160.9344, 4)
    expect(odometerUnitLabel('imperial')).toBe('mi')
  })

  it('formats odometers for display', () => {
    expect(formatOdometer(null, 'metric')).toBe('—')
    const expected = new Intl.NumberFormat(undefined, {
      maximumFractionDigits: 1,
    }).format(1000)
    expect(formatOdometer(1609.344, 'imperial')).toBe(`${expected} mi`)
    expect(formatOdometer(1234.5, 'metric')).toContain('km')
  })

  it('builds editable input strings', () => {
    expect(odometerToInput(null, 'metric')).toBe('')
    expect(odometerToInput(1000, 'metric')).toBe('1000')
    expect(odometerToInput(1609.344, 'imperial')).toBe('1000')
    expect(odometerToInput(100.25, 'metric')).toBe('100.3')
  })

  it('persists the app-wide preference', () => {
    expect(loadUnitSystem()).toBe('metric')

    saveUnitSystem('imperial')
    expect(loadUnitSystem()).toBe('imperial')

    saveUnitSystem('metric')
    expect(loadUnitSystem()).toBe('metric')
  })
})
