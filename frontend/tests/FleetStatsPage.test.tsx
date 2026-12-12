import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import type { FillUp } from '../src/api/fill-ups'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { Vehicle } from '../src/api/vehicles'
import { todayISO } from '../src/dates'
import { FleetStatsPage } from '../src/pages/FleetStatsPage'
import { deleteAllLocalDatabases } from '../src/local/db'
import { clearWorkspaceMode } from '../src/local/workspace'
import { TestQueryProvider } from './test-utils'

const civic: Vehicle = {
  id: 'v1',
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

const corolla: Vehicle = {
  id: 'v2',
  name: 'Corolla',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: null,
  starting_odometer_km: null,
  notes: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function monthsAgo(months: number): string {
  const now = new Date()
  const date = new Date(now.getFullYear(), now.getMonth() - months, 10, 10)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}T10:00:00`
}

function fillUp(
  id: string,
  vehicleId: string,
  filledAt: string,
  odometerKm: number,
): FillUp {
  return {
    id,
    vehicle_id: vehicleId,
    filled_at: filledAt,
    odometer_km: odometerKm,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

const current = `${todayISO()}T10:00:00`
const civicFillUps = [
  fillUp('c1', 'v1', monthsAgo(3), 1000),
  fillUp('c2', 'v1', monthsAgo(1), 1200),
  fillUp('c3', 'v1', current, 1500),
]
const corollaFillUps = [
  fillUp('r1', 'v2', monthsAgo(2), 2000),
  fillUp('r2', 'v2', current, 2100),
]
const civicMaintenance: MaintenanceRecord[] = [
  {
    id: 'm1',
    vehicle_id: 'v1',
    service_type: 'oil_change',
    service_types: ['oil_change'],
    performed_at: todayISO(),
    odometer_km: 1500,
    cost: 100,
    vendor: null,
    notes: null,
    items: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
]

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
      if (url.includes('/api/v1/vehicles?')) {
        return jsonResponse({ items: [civic, corolla] })
      }
      if (url.includes('/vehicles/v1/maintenance-reminders')) {
        return jsonResponse({ items: [] })
      }
      if (url.includes('/vehicles/v1/maintenance')) {
        return jsonResponse({ items: civicMaintenance })
      }
      if (url.includes('/vehicles/v1/fill-ups')) {
        return jsonResponse({ items: civicFillUps })
      }
      if (url.includes('/vehicles/v2/maintenance-reminders')) {
        return jsonResponse({ items: [] })
      }
      if (url.includes('/vehicles/v2/maintenance')) {
        return jsonResponse({ items: [] })
      }
      if (url.includes('/vehicles/v2/fill-ups')) {
        return jsonResponse({ items: corollaFillUps })
      }
      return jsonResponse({ items: [] })
    }),
  )
}

function renderPage() {
  return render(
    <TestQueryProvider>
      <MemoryRouter>
        <FleetStatsPage />
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

function cardValue(label: string): string {
  const card = Array.from(document.querySelectorAll('.stat-card')).find(
    (element) =>
      element.querySelector('.stat-card__label')?.textContent === label,
  )
  return card?.querySelector('.stat-card__value')?.textContent ?? ''
}

beforeEach(async () => {
  localStorage.clear()
  clearWorkspaceMode()
  await deleteAllLocalDatabases()
  stubApi()
})

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('FleetStatsPage', () => {
  it('defaults to the last 12 months with a monthly breakdown', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Insights' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/^All vehicles · /)).toBeInTheDocument()
    expect(cardValue('Fill-ups')).toBe('5')
    expect(cardValue('Maintenance')).toBe('$100.00')
    expect(cardValue('Total spend')).toBe('$400.00')
    expect(cardValue('Fuel')).toBe('200 l')
    expect(cardValue('Distance')).toBe('600 km')

    expect(
      screen.getByRole('heading', { name: 'Monthly breakdown' }),
    ).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByText('$400.00')).toBeInTheDocument()
    expect(within(table).getByText('$300.00')).toBeInTheDocument()
  })

  it('scopes the totals to the selected vehicles', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Insights' })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Corolla' }))

    expect(await screen.findByText(/^Civic · /)).toBeInTheDocument()
    expect(cardValue('Fill-ups')).toBe('3')
    expect(cardValue('Maintenance')).toBe('$100.00')
    expect(cardValue('Total spend')).toBe('$280.00')
    expect(
      screen.queryByRole('checkbox', { name: 'Corolla' }),
    ).not.toBeChecked()
  })

  it('shows an empty scope when no vehicles are included', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Insights' })

    fireEvent.click(screen.getByRole('checkbox', { name: 'All vehicles' }))

    expect(
      await screen.findByText(/^No vehicles selected · /),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Select at least one vehicle/),
    ).toBeInTheDocument()
  })

  it('recomputes for a finer preset and seeds custom dates', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Insights' })

    const period = screen.getByRole('combobox', { name: 'Period' })
    fireEvent.change(period, { target: { value: 'month' } })
    await waitFor(() => expect(cardValue('Fill-ups')).toBe('2'))
    expect(cardValue('Total spend')).toBe('$220.00')

    fireEvent.change(period, { target: { value: 'custom' } })
    const from = screen.getByLabelText('From') as HTMLInputElement
    const to = screen.getByLabelText('To') as HTMLInputElement
    expect(from.value).not.toBe('')
    expect(to.value).toBe(todayISO())

    fireEvent.change(from, { target: { value: '2030-01-01' } })
    expect(
      screen.getByText('Start date must be on or before end date.'),
    ).toBeInTheDocument()
  })
})
