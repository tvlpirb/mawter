import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  createMemoryRouter,
  createRoutesFromElements,
  MemoryRouter,
  Route,
  RouterProvider,
  Routes,
} from 'react-router-dom'

import { VehicleFormPage } from '../src/pages/VehicleFormPage'
import { TestQueryProvider } from './test-utils'

const vehicle = {
  id: 'abc',
  name: 'Daily driver',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: 'ABC-123',
  starting_odometer_km: 1000,
  notes: 'Garage kept',
  archived_at: null,
  created_at: '2026-12-04T00:00:00+00:00',
  updated_at: '2026-12-04T00:00:00+00:00',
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
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

function renderEdit() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/vehicles/abc/edit']}>
        <Routes>
          <Route
            path="/vehicles/:vehicleId/edit"
            element={<VehicleFormPage mode="edit" />}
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
})

describe('VehicleFormPage', () => {
  it('validates required fields before submitting', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    renderCreate()
    fireEvent.click(screen.getByRole('button', { name: 'Save vehicle' }))

    expect(await screen.findByText('Name is required.')).toBeInTheDocument()
    expect(screen.getByText('Make is required.')).toBeInTheDocument()
    expect(screen.getByText('Model is required.')).toBeInTheDocument()
    expect(screen.getByText('Year is required.')).toBeInTheDocument()
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Name/)),
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('creates a vehicle and navigates to its detail page', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ ...vehicle, id: 'new-id' }, 201))
    vi.stubGlobal('fetch', fetchMock)

    renderCreate()
    fireEvent.change(screen.getByLabelText(/^Name/), {
      target: { value: ' Daily ' },
    })
    fireEvent.change(screen.getByLabelText(/^Make/), {
      target: { value: ' Toyota ' },
    })
    fireEvent.change(screen.getByLabelText(/^Model/), {
      target: { value: ' Corolla ' },
    })
    fireEvent.change(screen.getByLabelText(/^Year/), {
      target: { value: '2020' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save vehicle' }))

    expect(await screen.findByText('Vehicle list')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles'),
      expect.objectContaining({ method: 'POST' }),
    )
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(init.body))).toMatchObject({
      name: 'Daily',
      make: 'Toyota',
      model: 'Corolla',
      year: 2020,
      license_plate: null,
      starting_odometer_km: null,
      notes: null,
    })
  })

  it('sends only changed fields when editing', async () => {
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        Promise.resolve(
          init?.method === 'PATCH'
            ? jsonResponse({ ...vehicle, name: 'Renamed' })
            : jsonResponse(vehicle),
        ),
    )
    vi.stubGlobal('fetch', fetchMock)

    renderEdit()
    const name = (await screen.findByDisplayValue('Daily driver')) as HTMLInputElement
    fireEvent.change(name, { target: { value: 'Renamed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save vehicle' }))

    expect(await screen.findByText('Vehicle detail')).toBeInTheDocument()

    const patchCall = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'PATCH',
    )
    expect(patchCall).toBeDefined()
    const init = patchCall?.[1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual({ name: 'Renamed' })
  })

  it('replaces the edit form in history after saving', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL) => Promise.resolve(jsonResponse(vehicle))),
    )

    const router = createMemoryRouter(
      createRoutesFromElements(
        <Route>
          <Route path="/vehicles/:vehicleId/edit" element={<VehicleFormPage mode="edit" />} />
          <Route path="/vehicles/:vehicleId" element={<div>Vehicle detail</div>} />
        </Route>,
      ),
      { initialEntries: ['/vehicles/abc', '/vehicles/abc/edit'] },
    )
    render(
      <TestQueryProvider>
        <RouterProvider router={router} />
      </TestQueryProvider>,
    )

    await screen.findByDisplayValue('Daily driver')
    fireEvent.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles/abc'))
    await router.navigate(-1)
    expect(router.state.location.pathname).not.toBe('/vehicles/abc/edit')
  })
})


describe('VehicleFormPage starter maintenance', () => {
  function stubTemplates() {
    const reminderBodies: Array<Record<string, unknown>> = []
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/maintenance-reminders')) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        reminderBodies.push(body)
        return Promise.resolve(
          jsonResponse(
            {
              id: 'r1',
              vehicle_id: 'v1',
              service_type: body.service_type,
              interval_days: body.interval_days,
              interval_km: body.interval_km,
              due_on: null,
              baseline_at: '2026-01-01',
              baseline_odometer_km: null,
              created_at: '2026-01-01T00:00:00Z',
              updated_at: '2026-01-01T00:00:00Z',
            },
            201,
          ),
        )
      }
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>
        return Promise.resolve(
          jsonResponse({ ...vehicle, id: body.id, name: body.name }, 201),
        )
      }
      return Promise.resolve(jsonResponse(vehicle))
    })
    vi.stubGlobal('fetch', fetchMock)
    return reminderBodies
  }

  function fillRequired() {
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Car' } })
    fireEvent.change(screen.getByLabelText(/^Make/), { target: { value: 'Honda' } })
    fireEvent.change(screen.getByLabelText(/^Model/), { target: { value: 'Civic' } })
    fireEvent.change(screen.getByLabelText(/^Year/), { target: { value: '2020' } })
  }

  it('creates the default starter reminders with the vehicle', async () => {
    const bodies = stubTemplates()
    renderCreate()
    fillRequired()
    fireEvent.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(bodies).toHaveLength(3))
    expect(bodies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          service_type: 'oil_change',
          interval_days: 365,
          interval_km: 10000,
        }),
        expect.objectContaining({
          service_type: 'tires',
          interval_days: 183,
          interval_km: 10000,
        }),
        expect.objectContaining({
          service_type: 'inspection',
          interval_days: 365,
          interval_km: null,
        }),
      ]),
    )
  })

  it('lets you tweak or disable templates before saving', async () => {
    const bodies = stubTemplates()
    renderCreate()
    fillRequired()

    fireEvent.change(screen.getByLabelText('Oil change months'), {
      target: { value: '24' },
    })
    fireEvent.click(screen.getByLabelText('Inspection'))
    fireEvent.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          service_type: 'oil_change',
          interval_days: 730,
        }),
      ]),
    )
    expect(
      bodies.some((body) => body.service_type === 'inspection'),
    ).toBe(false)
  })
})
