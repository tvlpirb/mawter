import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { FleetServiceHistoryPage } from '../src/pages/FleetServiceHistoryPage'
import { TestQueryProvider } from './test-utils'

const vehicle = {
  id: 'v1',
  name: 'Daily',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: null,
  starting_odometer_km: 1000,
  notes: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const record = {
  id: 'm1',
  vehicle_id: 'v1',
  service_type: 'oil_change',
  service_types: ['oil_change', 'oil_filter'],
  performed_at: '2026-11-20',
  odometer_km: 15000,
  cost: 120,
  vendor: 'Garage',
  notes: 'Synthetic',
  items: [],
  created_at: '2026-11-20T00:00:00Z',
  updated_at: '2026-11-20T00:00:00Z',
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderPage() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/service/history']}>
        <Routes>
          <Route path="/service/history" element={<FleetServiceHistoryPage />} />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('FleetServiceHistoryPage', () => {
  it('lists logged services across vehicles with costs and history links', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input)
        if (url.includes('/api/v1/vehicles?status=active')) {
          return json({ items: [vehicle] })
        }
        if (url.includes('/vehicles/v1/maintenance-reminders')) {
          return json({ items: [] })
        }
        if (url.includes('/vehicles/v1/maintenance')) {
          return json({ items: [record] })
        }
        return json({ items: [] })
      }),
    )

    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Service history' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Nov 20')).toBeInTheDocument()
    expect(
      screen.getByText(/Oil change \+ Oil filter · 15,000 km · Garage/),
    ).toBeInTheDocument()
    expect(screen.getByText('$120.00')).toBeInTheDocument()
    expect(
      screen.getByRole('link', {
        name: /Nov 20.*Oil change \+ Oil filter/i,
      }),
    ).toHaveAttribute(
      'href',
      '/vehicles/v1/maintenance/service/oil_change',
    )
  })
})
