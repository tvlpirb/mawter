import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../src/webgl', () => ({ supportsWebGL: () => true }))

vi.mock('../src/components/VehicleScene', () => ({
  default: ({
    points,
    selectedId,
    modelId,
  }: {
    points: { id: string; label: string }[]
    selectedId: string | null
    modelId: string
  }) => (
    <div>
      <p>3D scene mock</p>
      <span data-testid="selected-point">{selectedId}</span>
      <span data-testid="scene-model">{modelId}</span>
      <span>{points.length} points</span>
    </div>
  ),
}))

import { ServiceMapPage } from '../src/pages/ServiceMapPage'
import { TestQueryProvider } from './test-utils'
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

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      if (url.includes('/maintenance-reminders')) {
        return jsonResponse({ items: [] })
      }
      if (url.includes('/maintenance')) {
        return jsonResponse({ items: [] })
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
  localStorage.clear()
})

describe('ServiceMapPage 3D mode', () => {
  it('loads the 3D scene when WebGL is available and can switch to flat', async () => {
    stubApi()
    renderMap()

    expect(await screen.findByText('3D scene mock')).toBeInTheDocument()
    expect(screen.getByTestId('selected-point')).toHaveTextContent('engine-oil')
    expect(screen.getByText('10 points')).toBeInTheDocument()
    expect(screen.getByTestId('scene-model')).toHaveTextContent('lc200')

    fireEvent.change(screen.getByLabelText('3D model'), {
      target: { value: 'civic2000' },
    })
    expect(screen.getByTestId('scene-model')).toHaveTextContent('civic2000')

    fireEvent.click(screen.getByRole('button', { name: 'Flat' }))
    expect(
      screen.getByRole('button', { name: /Oil & filter location/ }),
    ).toBeInTheDocument()
    expect(screen.queryByText('3D scene mock')).not.toBeInTheDocument()
  })
})
