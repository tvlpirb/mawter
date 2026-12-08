import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { StatsPage } from '../src/pages/StatsPage'
import { TestQueryProvider } from './test-utils'

const vehicle = {
  id: 'abc',
  name: 'Civic',
  make: 'Honda',
  model: 'Civic',
  year: 2021,
  license_plate: null,
  starting_odometer_km: null,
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

function stubApi(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      if (url.includes('/maintenance')) {
        return jsonResponse({ items: [] })
      }
      if (url.includes('/fill-ups')) {
        return jsonResponse({ items: [] })
      }
      return jsonResponse(vehicle)
    }),
  )
}

function renderStats(state?: Record<string, unknown>) {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={[{ pathname: '/vehicles/abc/stats', state }]}>
        <Routes>
          <Route path="/vehicles/:vehicleId/stats" element={<StatsPage />} />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('StatsPage back link', () => {
  it('returns to Home when opened from Home', async () => {
    stubApi()
    renderStats({ from: 'home' })

    const back = await screen.findByRole('link', { name: '← Back' })
    expect(back).toHaveAttribute('href', '/')
  })

  it('returns to the vehicle otherwise', async () => {
    stubApi()
    renderStats()

    const back = await screen.findByRole('link', { name: '← Back' })
    expect(back).toHaveAttribute('href', '/vehicles/abc')
  })
})
