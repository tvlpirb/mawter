import { describe, expect, it } from 'vitest'

import { colorFromId, initialsFromName } from '../src/vehicle-avatar'

describe('vehicle avatar', () => {
  it('derives initials from one or two words', () => {
    expect(initialsFromName('Daily driver')).toBe('DD')
    expect(initialsFromName('  Weekend  ')).toBe('WE')
    expect(initialsFromName('Roadster')).toBe('RO')
    expect(initialsFromName('   ')).toBe('?')
  })

  it('derives a stable color from the vehicle id', () => {
    const color = colorFromId('6215823a-453c-4339-aa0b-45285dbc1b8d')

    expect(color).toMatch(/^#[0-9a-f]{6}$/i)
    expect(colorFromId('6215823a-453c-4339-aa0b-45285dbc1b8d')).toBe(color)
  })
})
