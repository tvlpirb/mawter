import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { MaintenanceList } from '../src/components/MaintenanceList'
import { MaintenanceFormPage } from '../src/pages/MaintenanceFormPage'
import { TestQueryProvider } from './test-utils'
import type { Vehicle } from '../src/api/vehicles'
import type { MaintenanceRecord } from '../src/api/maintenance'

const vehicle: Vehicle = {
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

const record: MaintenanceRecord = {
  id: 'm1',
  vehicle_id: 'v1',
  service_type: 'oil_change',
  performed_at: '2026-12-01',
  odometer_km: 15000,
  cost: 120,
  vendor: 'Garage',
  notes: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi(records: MaintenanceRecord[] = [record]) {
  const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/maintenance')) {
      if (init?.method === 'DELETE') {
        return new Response(null, { status: 204 })
      }
      return jsonResponse({ items: records })
    }
    if (url.includes('/fill-ups')) {
      return jsonResponse({ items: [] })
    }
    if (url.includes('/api/v1/vehicles/v1')) {
      return jsonResponse(vehicle)
    }
    return jsonResponse({ items: [] })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderList() {
  return render(
    <TestQueryProvider>
      <MemoryRouter>
        <MaintenanceList vehicle={vehicle} />
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

function renderForm() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/vehicles/v1/maintenance/new']}>
        <Routes>
          <Route
            path="/vehicles/:vehicleId/maintenance/new"
            element={<MaintenanceFormPage mode="create" />}
          />
          <Route path="/vehicles/:vehicleId" element={<div>Vehicle detail</div>} />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('MaintenanceList', () => {
  it('shows an empty state when there are no records', async () => {
    stubApi([])
    renderList()

    expect(await screen.findByText('No maintenance yet')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Add maintenance' }),
    ).toBeInTheDocument()
  })

  it('lists records and deletes after confirmation', async () => {
    const fetchMock = stubApi()
    renderList()

    expect(await screen.findByText('Oil change')).toBeInTheDocument()
    expect(screen.getByText(/\$120\.00/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/maintenance/m1'),
        expect.objectContaining({ method: 'DELETE' }),
      )
    })
  })
})

describe('MaintenanceFormPage', () => {
  it('validates the odometer before submitting', async () => {
    const fetchMock = stubApi([])
    renderForm()

    const odometer = (await screen.findByLabelText(/^Odometer/)) as HTMLInputElement
    fireEvent.change(odometer, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save maintenance' }))

    expect(await screen.findByText('Odometer is required.')).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
      ),
    ).toBe(false)
  })
})
