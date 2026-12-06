import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createFillUp,
  deleteFillUp,
  listFillUps,
  updateFillUp,
} from '../src/api/fill-ups'

const fillUp = {
  id: 'f1',
  vehicle_id: 'v1',
  filled_at: '2026-12-01T10:00:00',
  odometer_km: 1000,
  volume_l: 40,
  price_per_liter: 1.5,
  is_partial: false,
  station: null,
  notes: null,
  created_at: '2026-12-01T00:00:00+00:00',
  updated_at: '2026-12-01T00:00:00+00:00',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fill-up API client', () => {
  it('lists fill-ups from the items envelope', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [fillUp] }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(listFillUps('v1')).resolves.toEqual([fillUp])
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles/v1/fill-ups'),
      expect.anything(),
    )
  })

  it('creates a fill-up with JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(fillUp, 201))
    vi.stubGlobal('fetch', fetchMock)

    const input = {
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1000,
      volume_l: 40,
      price_per_liter: 1.5,
      is_partial: false,
      station: null,
      notes: null,
    }

    await expect(createFillUp('v1', input)).resolves.toEqual(fillUp)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles/v1/fill-ups'),
      expect.objectContaining({ method: 'POST', body: JSON.stringify(input) }),
    )
  })

  it('updates a fill-up with PATCH', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(fillUp))
    vi.stubGlobal('fetch', fetchMock)

    await updateFillUp('v1', 'f1', { notes: 'Updated' })

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles/v1/fill-ups/f1'),
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ notes: 'Updated' }),
      }),
    )
  })

  it('resolves a 204 delete', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(deleteFillUp('v1', 'f1')).resolves.toBeUndefined()
  })
})
