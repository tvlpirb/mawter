import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { SearchPage } from '../src/pages/SearchPage'
import { TestQueryProvider } from './test-utils'
import type { FillUp } from '../src/api/fill-ups'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { Vehicle } from '../src/api/vehicles'

const vehicle: Vehicle = {
  id: 'v1',
  name: 'Land Cruiser',
  make: 'Toyota',
  model: 'Land Cruiser',
  year: 2019,
  license_plate: 'KCA 404',
  starting_odometer_km: 1000,
  notes: 'Overland build',
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const fillUp: FillUp = {
  id: 'f1',
  vehicle_id: 'v1',
  filled_at: '2026-12-01T10:00:00',
  odometer_km: 15000,
  volume_l: 80,
  price_per_liter: 1.5,
  is_partial: false,
  station: 'Shell Highway',
  notes: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
}

const record: MaintenanceRecord = {
  id: 'm1',
  vehicle_id: 'v1',
  service_type: 'oil_change',
  service_types: ['oil_change', 'oil_filter'],
  performed_at: '2026-11-01',
  odometer_km: 14000,
  cost: 120,
  vendor: 'Garage 42',
  notes: 'Synthetic 5W-30',
  items: [{ id: 'i1', name: 'Oil filter', cost: 40 }],
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      if (url.includes('/maintenance')) {
        return jsonResponse({ items: [record] })
      }
      if (url.includes('/fill-ups')) {
        return jsonResponse({ items: [fillUp] })
      }
      if (url.includes('/api/v1/vehicles')) {
        return jsonResponse({ items: [vehicle] })
      }
      return jsonResponse({ items: [] })
    }),
  )
}

function renderSearch() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/search']}>
        <Routes>
          <Route path="/search" element={<SearchPage />} />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('SearchPage', () => {
  it('prompts for a query and explains the shortcut', () => {
    stubApi()
    renderSearch()

    expect(
      screen.getByLabelText('Search everything'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Press \/ or ⌘K/)).toBeInTheDocument()
  })

  it('groups results and links to the right screens', async () => {
    stubApi()
    renderSearch()
    const input = screen.getByLabelText('Search everything')

    fireEvent.change(input, { target: { value: 'shell' } })
    expect(
      await screen.findByRole('heading', { name: 'Fuel' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /Shell Highway/ }),
    ).toHaveAttribute('href', '/vehicles/v1?log=fuel')

    fireEvent.change(input, { target: { value: 'garage' } })
    expect(
      await screen.findByRole('heading', { name: 'Maintenance' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /Oil change/ }),
    ).toHaveAttribute(
      'href',
      '/vehicles/v1/maintenance/service/oil_change',
    )

    fireEvent.change(input, { target: { value: 'overland' } })
    expect(
      await screen.findByRole('heading', { name: 'Vehicles' }),
    ).toBeInTheDocument()
    const vehicleGroup = screen
      .getByRole('heading', { name: 'Vehicles' })
      .closest('section')
    expect(vehicleGroup).not.toBeNull()
    expect(
      within(vehicleGroup as HTMLElement).getByRole('link', {
        name: /Land Cruiser/,
      }),
    ).toHaveAttribute('href', '/vehicles/v1')
  })

  it('explains when nothing matches', async () => {
    stubApi()
    renderSearch()

    fireEvent.change(screen.getByLabelText('Search everything'), {
      target: { value: 'nothing-here' },
    })

    expect(
      await screen.findByText('No matches for “nothing-here”.'),
    ).toBeInTheDocument()
  })
})
