import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { ServiceMapPage } from '../src/pages/ServiceMapPage'
import { TestQueryProvider } from './test-utils'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { MaintenanceReminder } from '../src/api/reminders'
import type { Vehicle } from '../src/api/vehicles'

const vehicle: Vehicle = {
  id: 'v1',
  name: 'Land Cruiser',
  make: 'Toyota',
  model: 'Land Cruiser',
  year: 2019,
  license_plate: null,
  starting_odometer_km: 1000,
  notes: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const oilRecord: MaintenanceRecord = {
  id: 'm1',
  vehicle_id: 'v1',
  service_type: 'oil_change',
  service_types: ['oil_change', 'oil_filter'],
  performed_at: '2026-11-01',
  odometer_km: 14000,
  cost: 120,
  vendor: null,
  notes: null,
  items: [],
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
}

const tireReminder: MaintenanceReminder = {
  id: 'r1',
  vehicle_id: 'v1',
  service_type: 'tires',
  interval_days: 1,
  interval_km: null,
  due_on: null,
  baseline_at: '2020-01-01',
  baseline_odometer_km: 1000,
  created_at: '2020-01-01T00:00:00Z',
  updated_at: '2020-01-01T00:00:00Z',
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi(
  records: MaintenanceRecord[] = [oilRecord],
  reminders: MaintenanceReminder[] = [tireReminder],
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      if (url.includes('/maintenance-reminders')) {
        return jsonResponse({ items: reminders })
      }
      if (url.includes('/maintenance')) {
        return jsonResponse({ items: records })
      }
      if (url.includes('/fill-ups')) {
        return jsonResponse({ items: [] })
      }
      if (url.includes('/api/v1/vehicles/v1')) {
        return jsonResponse(vehicle)
      }
      return jsonResponse({ items: [] })
    }),
  )
}

function renderMap() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/vehicles/v1/diagram']}>
        <Routes>
          <Route
            path="/vehicles/:vehicleId/diagram"
            element={<ServiceMapPage />}
          />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ServiceMapPage', () => {
  it('defaults to the most urgent service and switches on selection', async () => {
    stubApi()
    renderMap()

    expect(
      await screen.findByRole('heading', { name: 'Tires' }),
    ).toBeInTheDocument()
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0)
    expect(
      screen.getByRole('button', { name: 'Tires location, Overdue' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Overdue (1)')).toBeInTheDocument()
    expect(screen.getByText('Due soon or 75% used (0)')).toBeInTheDocument()
    expect(screen.getByText('On track (0)')).toBeInTheDocument()
    expect(screen.getByText('Not tracked (9)')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'View history' }),
    ).toHaveAttribute('href', '/vehicles/v1/maintenance/service/tires')
    expect(
      screen.getByRole('link', { name: 'Edit reminder' }),
    ).toHaveAttribute('href', '/vehicles/v1/reminders/r1/edit')

    fireEvent.click(
      screen.getByRole('button', { name: /Select Oil & filter/ }),
    )

    expect(
      screen.getByRole('heading', { name: 'Oil & filter' }),
    ).toBeInTheDocument()
    expect(screen.getByText('1 service · $120.00')).toBeInTheDocument()
    expect(screen.queryByText('Never logged')).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Add reminder' }),
    ).toHaveAttribute(
      'href',
      '/vehicles/v1/reminders/new?service_type=oil_change',
    )
  })

  it('shows an untracked service with its next step', async () => {
    stubApi([], [])
    renderMap()

    expect(
      await screen.findByRole('heading', { name: 'Oil & filter' }),
    ).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: /Select Brakes/ }),
    )

    expect(
      screen.getByRole('heading', { name: 'Brakes' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Never logged')).toBeInTheDocument()
    expect(screen.getByText('No reminder set')).toBeInTheDocument()
    expect(
      screen.getByText(/No record or reminder for this service yet/),
    ).toBeInTheDocument()
  })
})
