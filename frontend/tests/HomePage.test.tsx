import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import type { Vehicle } from '../src/api/vehicles'
import { HomePage } from '../src/pages/HomePage'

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
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/vehicles/:vehicleId/fill-ups/new"
          element={<div>Add fill-up form</div>}
        />
        <Route path="/vehicles/new" element={<div>Add vehicle</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('HomePage', () => {
  it('opens the fill-up form directly for a single vehicle', async () => {
    stubFetch([makeVehicle('v1', 'Daily driver')])

    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Add fill-up' }))

    expect(await screen.findByText('Add fill-up form')).toBeInTheDocument()
  })

  it('shows a vehicle picker when there are several vehicles', async () => {
    stubFetch([
      makeVehicle('v1', 'Daily driver'),
      makeVehicle('v2', 'Weekend'),
    ])

    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Add fill-up' }))

    expect(await screen.findByText('Add fill-up for')).toBeInTheDocument()
    expect(screen.getByText('Daily driver')).toBeInTheDocument()
    expect(screen.getByText('Weekend')).toBeInTheDocument()
  })

  it('goes to add a vehicle when none exist', async () => {
    stubFetch([])

    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Add fill-up' }))

    expect(await screen.findByText('Add vehicle')).toBeInTheDocument()
  })
})
