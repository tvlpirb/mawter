import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'

import { ServiceIcon } from '../src/components/ServiceIcon'

function iconFor(serviceType: string): Element | null {
  const { container } = render(<ServiceIcon serviceType={serviceType} />)
  return container.querySelector('.service-icon')
}

describe('ServiceIcon', () => {
  it('maps service types to distinct icons', () => {
    expect(iconFor('oil_change')?.getAttribute('data-icon')).toBe('drop')
    expect(iconFor('tires')?.getAttribute('data-icon')).toBe('tire')
    expect(iconFor('brakes')?.getAttribute('data-icon')).toBe('brake')
    expect(iconFor('battery')?.getAttribute('data-icon')).toBe('battery')
    expect(iconFor('inspection')?.getAttribute('data-icon')).toBe('clipboard')
    expect(iconFor('air_filter')?.getAttribute('data-icon')).toBe('airFilter')
    expect(iconFor('cabin_filter')?.getAttribute('data-icon')).toBe('cabinFilter')
    expect(iconFor('fuel_filter')?.getAttribute('data-icon')).toBe('fuelFilter')
    expect(iconFor('oil_filter')?.getAttribute('data-icon')).toBe('oilFilter')
  })

  it('falls back to a wrench for custom services', () => {
    expect(iconFor('Prop shaft greasing')?.getAttribute('data-icon')).toBe('wrench')
  })

  it('renders an svg and hides it from assistive tech', () => {
    const { container } = render(<ServiceIcon serviceType="tires" />)
    const icon = container.querySelector('.service-icon')
    expect(icon?.getAttribute('aria-hidden')).toBe('true')
    expect(icon?.querySelector('svg')).not.toBeNull()
  })
})
