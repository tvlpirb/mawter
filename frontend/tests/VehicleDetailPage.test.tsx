import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { VehicleDetailPage } from '../src/pages/VehicleDetailPage'
import { TestQueryProvider } from './test-utils'

const activeVehicle = {
  id: 'abc',
  name: 'Daily driver',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: null,
  starting_odometer_km: 1000,
  notes: null,
  archived_at: null,
  created_at: '2026-12-04T00:00:00+00:00',
  updated_at: '2026-12-04T00:00:00+00:00',
}

const archivedVehicle = {
  ...activeVehicle,
  archived_at: '2026-12-04T00:00:00+00:00',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderDetail() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/vehicles/abc']}>
        <Routes>
          <Route path="/vehicles/:vehicleId" element={<VehicleDetailPage />} />
          <Route path="/vehicles" element={<div>Vehicle list</div>} />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('VehicleDetailPage', () => {
  it('archives after confirmation and offers restore', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/maintenance')) {
        return Promise.resolve(jsonResponse({ items: [] }))
      }
      if (String(input).includes('/fill-ups')) {
        return Promise.resolve(jsonResponse({ items: [] }))
      }
      return Promise.resolve(
        init?.method === 'POST'
          ? jsonResponse(archivedVehicle)
          : jsonResponse(activeVehicle),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    renderDetail()
    expect(
      await screen.findByRole('heading', { name: 'Daily driver' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText(/hidden from the active list/i),
    ).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Archive' }))

    expect(
      await screen.findByRole('button', { name: 'Restore' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Archived')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles/abc/archive'),
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('shows a reminder summary linking to the reminders screen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input)
        if (url.includes('/maintenance-reminders')) {
          return jsonResponse({
            items: [
              {
                id: 'r1',
                vehicle_id: 'abc',
                service_type: 'oil_change',
                interval_days: 30,
                interval_km: null,
                due_on: null,
                baseline_at: '2026-01-01',
                baseline_odometer_km: 1000,
                created_at: '2026-01-01T00:00:00Z',
                updated_at: '2026-01-01T00:00:00Z',
              },
            ],
          })
        }
        if (url.includes('/maintenance')) {
          return jsonResponse({ items: [] })
        }
        if (url.includes('/fill-ups')) {
          return jsonResponse({ items: [] })
        }
        return jsonResponse(activeVehicle)
      }),
    )

    renderDetail()

    expect(await screen.findByText(/1 overdue/)).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /1 overdue/ }),
    ).toHaveAttribute('href', '/reminders?vehicle=abc')
  })

  it('restores an archived vehicle', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/maintenance')) {
        return Promise.resolve(jsonResponse({ items: [] }))
      }
      if (String(input).includes('/fill-ups')) {
        return Promise.resolve(jsonResponse({ items: [] }))
      }
      return Promise.resolve(
        init?.method === 'POST'
          ? jsonResponse(activeVehicle)
          : jsonResponse(archivedVehicle),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))

    expect(
      await screen.findByRole('button', { name: 'Archive' }),
    ).toBeInTheDocument()
  })

  it('warns about cascading logs before permanent deletion', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/maintenance')) {
        return Promise.resolve(jsonResponse({ items: [] }))
      }
      if (String(input).includes('/fill-ups')) {
        return Promise.resolve(jsonResponse({ items: [] }))
      }
      return Promise.resolve(
        init?.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : jsonResponse(archivedVehicle),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    renderDetail()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete permanently' }),
    )

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText(/fill-ups, maintenance records, and trips/i),
    ).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete permanently' }),
    )

    expect(await screen.findByText('Vehicle list')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles/abc'),
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('opens the maintenance tab when linked with ?log=maintenance', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        if (String(input).includes('/maintenance')) {
          return Promise.resolve(jsonResponse({ items: [] }))
        }
        if (String(input).includes('/fill-ups')) {
          return Promise.resolve(jsonResponse({ items: [] }))
        }
        return Promise.resolve(jsonResponse(activeVehicle))
      }),
    )

    render(
      <TestQueryProvider>
        <MemoryRouter initialEntries={['/vehicles/abc?log=maintenance']}>
          <Routes>
            <Route path="/vehicles/:vehicleId" element={<VehicleDetailPage />} />
          </Routes>
        </MemoryRouter>
      </TestQueryProvider>,
    )

    expect(
      (await screen.findByRole('tab', { name: 'Maintenance' })).getAttribute(
        'aria-selected',
      ),
    ).toBe('true')
  })

  it('switches between the mileage and maintenance logs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        if (String(input).includes('/maintenance')) {
          return Promise.resolve(jsonResponse({ items: [] }))
        }
        if (String(input).includes('/fill-ups')) {
          return Promise.resolve(jsonResponse({ items: [] }))
        }
        return Promise.resolve(jsonResponse(activeVehicle))
      }),
    )

    renderDetail()

    expect(await screen.findByText('No fill-ups yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Maintenance' }))
    expect(await screen.findByText('No maintenance yet')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Mileage log' }))
    expect(await screen.findByText('No fill-ups yet')).toBeInTheDocument()
  })

  it('keeps vehicle details when the fill-up list fails to load', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input).includes('/maintenance')) {
        return Promise.resolve(jsonResponse({ items: [] }))
      }
      if (String(input).includes('/fill-ups')) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return Promise.resolve(jsonResponse(activeVehicle))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderDetail()

    // The vehicle section still renders its own data…
    expect(
      await screen.findByRole('heading', { name: 'Daily driver' }),
    ).toBeInTheDocument()

    // …while the fill-up section fails independently with a retry affordance.
    expect(
      await screen.findByText(
        'Could not reach the server. Check your connection and try again.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})


describe('VehicleDetailPage maintenance focus', () => {
  it('highlights the service named in the URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/maintenance-reminders')) {
          return Promise.resolve(jsonResponse({ items: [] }))
        }
        if (url.includes('/maintenance')) {
          return Promise.resolve(
            jsonResponse({
              items: [
                {
                  id: 'm1',
                  vehicle_id: 'abc',
                  service_type: 'oil_change',
                  performed_at: '2026-11-01',
                  odometer_km: 5000,
                  cost: 120,
                  vendor: null,
                  notes: null,
                  items: [],
                  created_at: '2026-11-01T00:00:00Z',
                  updated_at: '2026-11-01T00:00:00Z',
                },
              ],
            }),
          )
        }
        if (url.includes('/fill-ups')) {
          return Promise.resolve(jsonResponse({ items: [] }))
        }
        return Promise.resolve(jsonResponse(activeVehicle))
      }),
    )

    render(
      <TestQueryProvider>
        <MemoryRouter
          initialEntries={['/vehicles/abc?log=maintenance&service=oil_change']}
        >
          <Routes>
            <Route path="/vehicles/:vehicleId" element={<VehicleDetailPage />} />
          </Routes>
        </MemoryRouter>
      </TestQueryProvider>,
    )

    await waitFor(() =>
      expect(
        document.querySelector('.schedule-item--highlight'),
      ).not.toBeNull(),
    )
  })
})
