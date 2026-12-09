import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { queryKeys } from '../src/api/queries'
import { VehicleFormPage } from '../src/pages/VehicleFormPage'
import { FillUpFormPage } from '../src/pages/FillUpFormPage'
import { TestQueryProvider } from './test-utils'
import { enqueueOp, listOps, pendingCount, removeOp } from '../src/offline/queue'
import { runSync } from '../src/offline/sync'

const store = vi.hoisted(() => new Map<string, unknown>())

vi.mock('idb-keyval', () => ({
  get: (key: string) => Promise.resolve(store.get(key)),
  set: (key: string, value: unknown) => {
    store.set(key, value)
    return Promise.resolve()
  },
  del: (key: string) => {
    store.delete(key)
    return Promise.resolve()
  },
}))

const vehicleBody = {
  id: 'v2',
  name: 'Car',
  make: 'Honda',
  model: 'Civic',
  year: 2020,
  license_plate: null,
  starting_odometer_km: null,
  notes: null,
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
      <MemoryRouter initialEntries={['/vehicles/new']}>
        <Routes>
          <Route path="/vehicles/new" element={<VehicleFormPage mode="create" />} />
          <Route path="/vehicles" element={<div>Vehicle list</div>} />
          <Route path="/vehicles/:vehicleId" element={<div>Vehicle detail</div>} />
          <Route
            path="/vehicles/:vehicleId/templates"
            element={<div>Templates screen</div>}
          />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

beforeEach(() => {
  store.clear()
  window.dispatchEvent(new Event('online'))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.dispatchEvent(new Event('online'))
})

describe('offline queue', () => {
  it('enqueues, lists, and removes operations in order', async () => {
    await enqueueOp({ id: 'a', kind: 'delete-vehicle', vehicleId: 'v1' })
    await enqueueOp({ id: 'b', kind: 'create-vehicle', body: vehicleBody })

    expect(await pendingCount()).toBe(2)
    expect((await listOps()).map((op) => op.id)).toEqual(['a', 'b'])

    await removeOp('a')
    expect(await pendingCount()).toBe(1)
  })
})

describe('runSync', () => {
  it('replays queued operations in order and clears them', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(jsonResponse({})),
    )
    vi.stubGlobal('fetch', fetchMock)

    await enqueueOp({ id: 'a', kind: 'delete-vehicle', vehicleId: 'v1' })
    await enqueueOp({ id: 'b', kind: 'create-vehicle', body: vehicleBody })

    const synced = await runSync()

    expect(synced).toBe(2)
    expect(await pendingCount()).toBe(0)
    const calls = fetchMock.mock.calls
    expect(String(calls[0]?.[0])).toContain('/api/v1/vehicles/v1')
    expect((calls[0]?.[1] as RequestInit | undefined)?.method).toBe('DELETE')
    expect(String(calls[1]?.[0])).toContain('/api/v1/vehicles')
    expect((calls[1]?.[1] as RequestInit | undefined)?.method).toBe('POST')
  })

  it('replays queued reminder writes', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(jsonResponse({})),
    )
    vi.stubGlobal('fetch', fetchMock)

    await enqueueOp({
      id: 'r',
      kind: 'create-reminder',
      vehicleId: 'v1',
      body: {
        id: 'r1',
        service_type: 'oil_change',
        interval_days: 365,
        interval_km: null,
      },
    })

    expect(await runSync()).toBe(1)
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      '/api/v1/vehicles/v1/maintenance-reminders',
    )
  })

  it('stops at the first failure and keeps the remaining operations', async () => {
    const fetchMock = vi.fn((input: unknown) => {
      if (String(input).includes('/api/v1/vehicles/v1')) {
        return Promise.resolve(new Response(null, { status: 500 }))
      }
      return Promise.resolve(jsonResponse({}))
    })
    vi.stubGlobal('fetch', fetchMock)

    await enqueueOp({ id: 'a', kind: 'delete-vehicle', vehicleId: 'v1' })
    await enqueueOp({ id: 'b', kind: 'create-vehicle', body: vehicleBody })

    const synced = await runSync()

    expect(synced).toBe(0)
    expect(await pendingCount()).toBe(2)
  })
})

describe('offline mutations', () => {
  it('queues a vehicle create when offline instead of calling the API', async () => {
    window.dispatchEvent(new Event('offline'))
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    renderCreate()
    fireEvent.change(screen.getByLabelText(/^Name/), {
      target: { value: 'Offline' },
    })
    fireEvent.change(screen.getByLabelText(/^Make/), {
      target: { value: 'Honda' },
    })
    fireEvent.change(screen.getByLabelText(/^Model/), {
      target: { value: 'Civic' },
    })
    fireEvent.change(screen.getByLabelText(/^Year/), {
      target: { value: '2021' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save vehicle' }))

    expect(await screen.findByText('Templates screen')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await pendingCount()).toBe(1)
    expect((await listOps())[0]?.kind).toBe('create-vehicle')
  })

  it('hydrates the fill-up form from the cache when offline', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    })
    const vehicle = {
      id: 'v1',
      name: 'Car',
      make: 'Honda',
      model: 'Civic',
      year: 2020,
      license_plate: null,
      starting_odometer_km: 1000,
      notes: null,
      archived_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    }
    qc.setQueryData(queryKeys.vehicles.detail(vehicle.id), vehicle)
    qc.setQueryData(queryKeys.fillUps.list(vehicle.id), [])

    window.dispatchEvent(new Event('offline'))
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/vehicles/${vehicle.id}/fill-ups/new`]}>
          <Routes>
            <Route
              path="/vehicles/:vehicleId/fill-ups/new"
              element={<FillUpFormPage mode="create" />}
            />
            <Route path="/vehicles/:vehicleId" element={<div>Vehicle detail</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(
      await screen.findByRole('heading', { name: 'Add fill-up' }),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
