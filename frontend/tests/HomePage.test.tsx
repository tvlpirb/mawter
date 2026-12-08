import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import type { Vehicle } from '../src/api/vehicles'
import { HomePage } from '../src/pages/HomePage'
import { TestQueryProvider } from './test-utils'

function makeVehicle(id: string, name: string): Vehicle {
  return {
    id,
    name,
    make: 'Toyota',
    model: 'Corolla',
    year: 2020,
    license_plate: null,
    starting_odometer_km: null,
    notes: null,
    archived_at: null,
    created_at: '2026-12-01T00:00:00+00:00',
    updated_at: '2026-12-01T00:00:00+00:00',
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubFetch(vehicles: Vehicle[]) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/health')) {
      return Promise.resolve(jsonResponse({ status: 'ok', database: 'connected' }))
    }
    if (url.includes('/maintenance')) {
      return Promise.resolve(jsonResponse({ items: [] }))
    }
    if (url.includes('/fill-ups')) {
      return Promise.resolve(jsonResponse({ items: [] }))
    }
    if (url.includes('/api/v1/vehicles')) {
      return Promise.resolve(jsonResponse({ items: vehicles }))
    }
    return Promise.resolve(jsonResponse({}))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderHome() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/vehicles/:vehicleId/fill-ups/new"
            element={<div>Add fill-up form</div>}
          />
          <Route path="/vehicles/new" element={<div>Add vehicle</div>} />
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

describe('HomePage', () => {
  it('shows an empty state when there are no vehicles', async () => {
    stubFetch([])

    renderHome()

    expect(await screen.findByText('No vehicles yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add vehicle' })).toBeInTheDocument()
  })

  it('opens the fill-up form for the single vehicle', async () => {
    stubFetch([makeVehicle('v1', 'Daily driver')])

    renderHome()
    await screen.findByText('Daily driver')

    fireEvent.click(screen.getByRole('button', { name: 'Add fill-up' }))

    expect(await screen.findByText('Add fill-up form')).toBeInTheDocument()
  })

  it('shows a vehicle switcher when there are several vehicles', async () => {
    stubFetch([
      makeVehicle('v1', 'Daily driver'),
      makeVehicle('v2', 'Weekend'),
    ])

    renderHome()

    expect(await screen.findByRole('tab', { name: 'Daily driver' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Weekend' })).toBeInTheDocument()
  })
})
