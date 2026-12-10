import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { TemplatesPage } from '../src/pages/TemplatesPage'
import { TestQueryProvider } from './test-utils'
import type { Vehicle } from '../src/api/vehicles'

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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubApi(existing: unknown[] = []) {
  const bodies: Array<Record<string, unknown>> = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: unknown, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/maintenance-reminders')) {
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>
          bodies.push(body)
          return Promise.resolve(
            jsonResponse(
              {
                id: `r-${body.service_type}`,
                vehicle_id: 'v1',
                service_type: body.service_type,
                interval_days: body.interval_days,
                interval_km: body.interval_km,
                due_on: null,
                baseline_at: '2026-01-01',
                baseline_odometer_km: 1000,
                created_at: '2026-01-01T00:00:00Z',
                updated_at: '2026-01-01T00:00:00Z',
              },
              201,
            ),
          )
        }
        return Promise.resolve(jsonResponse({ items: existing }))
      }
      return Promise.resolve(jsonResponse(vehicle))
    }),
  )
  return bodies
}

function renderTemplates() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/vehicles/v1/templates']}>
        <Routes>
          <Route path="/vehicles/:vehicleId/templates" element={<TemplatesPage />} />
          <Route
            path="/vehicles/:vehicleId"
            element={<div>Vehicle maintenance</div>}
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

describe('TemplatesPage', () => {
  it('adds the suggested templates by default', async () => {
    const bodies = stubApi()
    renderTemplates()

    expect(await screen.findByText('Maintenance templates')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Add selected' })[0]!)

    await waitFor(() => expect(bodies).toHaveLength(4))
    expect(bodies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ service_type: 'oil_change', interval_days: 365 }),
        expect.objectContaining({ service_type: 'oil_filter', interval_days: 365 }),
        expect.objectContaining({ service_type: 'tires', interval_days: 183 }),
        expect.objectContaining({ service_type: 'inspection', interval_days: 365 }),
      ]),
    )
    expect(await screen.findByText('Vehicle maintenance')).toBeInTheDocument()
  })

  it('marks existing reminders as added and skips them', async () => {
    const bodies = stubApi([
      {
        id: 'r1',
        vehicle_id: 'v1',
        service_type: 'oil_change',
        interval_days: 180,
        interval_km: null,
        due_on: null,
        baseline_at: '2026-01-01',
        baseline_odometer_km: 1000,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ])
    renderTemplates()

    expect(await screen.findByText('Added')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Add selected' })[0]!)

    await waitFor(() => expect(bodies).toHaveLength(3))
    expect(
      bodies.some((body) => body.service_type === 'oil_change'),
    ).toBe(false)
  })

  it('lets you tweak intervals and deselect services', async () => {
    const bodies = stubApi()
    renderTemplates()

    await screen.findByText('Maintenance templates')
    fireEvent.change(screen.getByLabelText('Oil change months'), {
      target: { value: '24' },
    })
    fireEvent.click(screen.getByLabelText('Inspection'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Add selected' })[0]!)

    await waitFor(() => expect(bodies).toHaveLength(3))
    expect(
      bodies.find((body) => body.service_type === 'oil_change')?.interval_days,
    ).toBe(730)
    expect(
      bodies.some((body) => body.service_type === 'inspection'),
    ).toBe(false)
  })
})


describe('TemplatesPage custom services', () => {
  it('lists a comprehensive set of services', async () => {
    stubApi()
    renderTemplates()

    expect(await screen.findByLabelText('Spark plugs')).toBeInTheDocument()
    expect(screen.getByLabelText('Differential fluid')).toBeInTheDocument()
    expect(screen.getByLabelText('Wheel alignment')).toBeInTheDocument()
  })

  it('adds a custom service alongside templates', async () => {
    const bodies = stubApi()
    renderTemplates()

    await screen.findByText('Maintenance templates')
    fireEvent.click(screen.getByRole('button', { name: 'Add custom service' }))
    fireEvent.change(screen.getByLabelText('Custom service name 1'), {
      target: { value: 'Prop shaft greasing' },
    })
    fireEvent.change(screen.getByLabelText('Custom service months 1'), {
      target: { value: '12' },
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add selected' })[0]!)

    await waitFor(() => expect(bodies).toHaveLength(5))
    expect(bodies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          service_type: 'Prop shaft greasing',
          interval_days: 365,
        }),
      ]),
    )
  })
})
