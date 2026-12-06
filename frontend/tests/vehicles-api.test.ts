import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '../src/api/client'
import {
  archiveVehicle,
  createVehicle,
  deleteVehicle,
  listVehicles,
  updateVehicle,
} from '../src/api/vehicles'

const vehicle = {
  id: 'abc',
  name: 'Daily driver',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: null,
  starting_odometer_km: null,
  notes: null,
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

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('vehicle API client', () => {
  it('lists vehicles from the items envelope', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [vehicle] }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(listVehicles('archived')).resolves.toEqual([vehicle])
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles?status=archived'),
      expect.objectContaining({ headers: expect.any(Headers) }),
    )
  })

  it('creates a vehicle with JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(vehicle, 201))
    vi.stubGlobal('fetch', fetchMock)
    const input = {
      name: 'Daily driver',
      make: 'Toyota',
      model: 'Corolla',
      year: 2020,
      license_plate: null,
      starting_odometer_km: null,
      notes: null,
    }

    await expect(createVehicle(input)).resolves.toEqual(vehicle)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(input),
      }),
    )
  })

  it('updates a vehicle with PATCH', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(vehicle))
    vi.stubGlobal('fetch', fetchMock)

    await updateVehicle('abc', { name: 'Renamed' })

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles/abc'),
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ name: 'Renamed' }),
      }),
    )
  })

  it('archives a vehicle', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ ...vehicle, archived_at: '2026-12-04T00:00:00Z' }))
    vi.stubGlobal('fetch', fetchMock)

    const archived = await archiveVehicle('abc')

    expect(archived.archived_at).not.toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/vehicles/abc/archive'),
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('resolves a 204 delete without parsing a body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(deleteVehicle('abc')).resolves.toBeUndefined()
  })

  it('maps validation errors to field messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            detail: [
              {
                loc: ['body', 'name'],
                msg: 'String should have at least 1 character',
                type: 'string_too_short',
              },
            ],
          },
          422,
        ),
      ),
    )

    await expect(listVehicles()).rejects.toMatchObject({
      status: 422,
      fieldErrors: { name: 'String should have at least 1 character' },
    })
  })

  it('normalizes network failures into ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(listVehicles()).rejects.toBeInstanceOf(ApiError)
    await expect(listVehicles()).rejects.toMatchObject({
      status: 0,
      detail: 'Could not reach the server. Check your connection and try again.',
    })
  })
})
