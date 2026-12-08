import { afterEach, describe, expect, it, vi } from 'vitest'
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
import type { Vehicle } from '../src/api/vehicles'
import { FillUpList } from '../src/components/FillUpList'
import { TestQueryProvider } from './test-utils'
import { formatMonthYear } from '../src/dates'
import { economyUnitLabel, formatEconomyValue } from '../src/economy'

const vehicle: Vehicle = {
  id: 'v1',
  name: 'Daily',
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

function fillUp(overrides: Partial<FillUp> = {}): FillUp {
  return {
    id: 'f1',
    vehicle_id: 'v1',
    filled_at: '2026-12-01T10:00:00',
    odometer_km: 1000,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: 'Shell',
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

function renderList() {
  return render(
    <TestQueryProvider>
      <MemoryRouter>
        <FillUpList vehicle={vehicle} />
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('FillUpList', () => {
  it('shows an empty state with an add action', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ items: [] })))

    renderList()

    expect(await screen.findByText('No fill-ups yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add fill-up' })).toBeInTheDocument()
  })

  it('groups entries by month and shows economy', async () => {
    const older = fillUp({
      id: 'a',
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1000,
      volume_l: 40,
    })
    const newer = fillUp({
      id: 'b',
      filled_at: '2026-12-20T10:00:00',
      odometer_km: 1200,
      volume_l: 40,
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ items: [newer, older] })))

    renderList()

    expect(await screen.findByText(formatMonthYear('2026-12-01'))).toBeInTheDocument()
    expect(
      screen.getByText(
        `${economyUnitLabel('l_per_100km')}: ${formatEconomyValue(5, 'l_per_100km')}`,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'l/100km' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'km/l' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'mpg' })).toBeInTheDocument()
  })

  it('marks partial fill-ups', async () => {
    const partial = fillUp({ is_partial: true })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ items: [partial] })))

    renderList()

    expect(await screen.findByTitle('Partial fill')).toBeInTheDocument()
  })

  it('animates the row menu closed before unmounting', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ items: [fillUp()] })),
    )

    renderList()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for 2026-12-01T10:00:00',
      }),
    )
    expect(screen.getByRole('menu')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close actions' }))
    // Still mounted while it animates out.
    expect(screen.getByRole('menu')).toBeInTheDocument()

    await waitFor(() =>
      expect(screen.queryByRole('menu')).not.toBeInTheDocument(),
    )
  })

  it('deletes a fill-up after confirming from the row menu', async () => {
    const entry = fillUp()
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      return Promise.resolve(jsonResponse({ items: [entry] }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderList()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for 2026-12-01T10:00:00',
      }),
    )

    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/no longer count toward economy/i)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/vehicles/v1/fill-ups/f1'),
        expect.objectContaining({ method: 'DELETE' }),
      )
    })
  })
})


describe('FillUpList stale records', () => {
  it('removes a row that was already deleted elsewhere', async () => {
    let deleted = false
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        deleted = true
        return Promise.resolve(new Response(null, { status: 404 }))
      }
      return Promise.resolve(
        jsonResponse({ items: deleted ? [] : [fillUp()] }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    renderList()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for 2026-12-01T10:00:00',
      }),
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }),
    )

    expect(await screen.findByText('No fill-ups yet')).toBeInTheDocument()
  })
})
