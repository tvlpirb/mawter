import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import type { FillUp } from '../src/api/fill-ups'
import type { Vehicle } from '../src/api/vehicles'
import { FillUpFormPage } from '../src/pages/FillUpFormPage'
import { TestQueryProvider } from './test-utils'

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
  created_at: '2026-12-01T00:00:00+00:00',
  updated_at: '2026-12-01T00:00:00+00:00',
}

function fillUp(overrides: Partial<FillUp> = {}): FillUp {
  return {
    id: 'f1',
    vehicle_id: 'v1',
    filled_at: '2026-12-01T10:00:00',
    odometer_km: 1200,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: '2026-12-01T00:00:00+00:00',
    updated_at: '2026-12-01T00:00:00+00:00',
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderCreate() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/vehicles/v1/fill-ups/new']}>
        <Routes>
          <Route
            path="/vehicles/:vehicleId/fill-ups/new"
            element={<FillUpFormPage mode="create" />}
          />
          <Route path="/vehicles/:vehicleId" element={<div>Vehicle detail</div>} />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

function stubFetch() {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/fill-ups')) {
      if (init?.method === 'POST') {
        return Promise.resolve(jsonResponse({ ...fillUp(), id: 'new' }, 201))
      }
      return Promise.resolve(jsonResponse({ items: [] }))
    }
    return Promise.resolve(jsonResponse(vehicle))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('FillUpFormPage', () => {
  it('creates a fill-up with a full odometer reading', async () => {
    const fetchMock = stubFetch()

    renderCreate()
    await screen.findByText(/Last known odometer/)

    fireEvent.change(screen.getByLabelText(/^Odometer/), {
      target: { value: '1200' },
    })
    fireEvent.change(screen.getByLabelText(/^Volume/), {
      target: { value: '40' },
    })
    fireEvent.change(screen.getByLabelText(/^Price/), {
      target: { value: '1.5' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save fill-up' }))

    expect(await screen.findByText('Vehicle detail')).toBeInTheDocument()

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(postCall).toBeDefined()
    const body = JSON.parse(String(postCall?.[1]?.body)) as Record<string, unknown>
    expect(body.filled_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/)
    expect(body.odometer_km).toBe(1200)
    expect(body.volume_l).toBe(40)
    expect(body.price_per_liter).toBe(1.5)
    expect(body.is_partial).toBe(false)
    expect(body.station).toBeNull()
    expect(body.notes).toBeNull()
  })

  it('derives the odometer from distance driven', async () => {
    const fetchMock = stubFetch()

    renderCreate()
    await screen.findByText(/Last known odometer/)

    fireEvent.click(screen.getByRole('button', { name: 'Distance driven' }))
    fireEvent.change(screen.getByLabelText(/^Distance/), {
      target: { value: '200' },
    })
    fireEvent.change(screen.getByLabelText(/^Volume/), {
      target: { value: '40' },
    })
    fireEvent.change(screen.getByLabelText(/^Price/), {
      target: { value: '1.5' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save fill-up' }))

    expect(await screen.findByText('Vehicle detail')).toBeInTheDocument()

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    const body = JSON.parse(String(postCall?.[1]?.body)) as Record<string, unknown>
    expect(body.odometer_km).toBe(1200)
  })

  it('links volume, price, and total three ways', async () => {
    stubFetch()

    renderCreate()
    await screen.findByText(/Last known odometer/)

    fireEvent.change(screen.getByLabelText(/^Volume/), {
      target: { value: '40' },
    })
    fireEvent.change(screen.getByLabelText(/^Price/), {
      target: { value: '1.5' },
    })

    expect(
      (screen.getByLabelText('Total cost') as HTMLInputElement).value,
    ).toBe('60')
  })

  it('clears the derived total when price is cleared', async () => {
    stubFetch()

    renderCreate()
    await screen.findByText(/Last known odometer/)

    fireEvent.change(screen.getByLabelText(/^Volume/), {
      target: { value: '40' },
    })
    fireEvent.change(screen.getByLabelText(/^Price/), {
      target: { value: '1.5' },
    })
    expect(
      (screen.getByLabelText('Total cost') as HTMLInputElement).value,
    ).toBe('60')

    fireEvent.change(screen.getByLabelText(/^Price/), {
      target: { value: '' },
    })
    expect(
      (screen.getByLabelText('Total cost') as HTMLInputElement).value,
    ).toBe('')
  })

  it('rejects missing required fields on submit', async () => {
    stubFetch()

    renderCreate()
    await screen.findByText(/Last known odometer/)

    fireEvent.click(screen.getByRole('button', { name: 'Save fill-up' }))

    expect(await screen.findByText('Odometer is required.')).toBeInTheDocument()
    expect(screen.getByText('Volume is required.')).toBeInTheDocument()
    expect(screen.getByText('Price is required.')).toBeInTheDocument()
  })

  it('marks a partial fill', async () => {
    const fetchMock = stubFetch()

    renderCreate()
    await screen.findByText(/Last known odometer/)

    fireEvent.change(screen.getByLabelText(/^Odometer/), {
      target: { value: '1200' },
    })
    fireEvent.change(screen.getByLabelText(/^Volume/), {
      target: { value: '40' },
    })
    fireEvent.change(screen.getByLabelText(/^Price/), {
      target: { value: '1.5' },
    })
    fireEvent.click(screen.getByLabelText(/partial fill/i))
    fireEvent.click(screen.getByRole('button', { name: 'Save fill-up' }))

    expect(await screen.findByText('Vehicle detail')).toBeInTheDocument()

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    const body = JSON.parse(String(postCall?.[1]?.body)) as Record<string, unknown>
    expect(body.is_partial).toBe(true)
  })
})
