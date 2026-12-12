import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCurrentUserId } from '../src/auth/session'
import * as repo from '../src/data/repository'
import { saveAttachment } from '../src/data/attachments'
import { sha256Hex } from '../src/attachments/hash'
import {
  finishWorkspaceLink,
  linkWorkspace,
} from '../src/data/workspace-link'
import {
  accountDatabaseName,
  deleteAllLocalDatabases,
  localDatabaseName,
  openLocalDatabase,
} from '../src/local/db'
import { clearWorkspaceMode, saveWorkspaceMode } from '../src/local/workspace'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function vehicleIdFromUrl(url: string): string {
  return url.match(/\/api\/v1\/vehicles\/([^/?]+)/)?.[1] ?? 'unknown'
}

type Fetcher = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>

beforeEach(async () => {
  await deleteAllLocalDatabases()
  saveWorkspaceMode('local')
  setCurrentUserId(null)
})

afterEach(async () => {
  clearWorkspaceMode()
  setCurrentUserId(null)
  vi.unstubAllGlobals()
  await deleteAllLocalDatabases()
})

async function seedWorkspace() {
  const vehicle = await repo.createVehicle({
    name: 'Local car',
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
  })
  await repo.createFillUp(vehicle.id, {
    filled_at: '2026-01-02T10:00:00',
    odometer_km: 1200,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
  })
  await repo.createMaintenance(vehicle.id, {
    service_type: 'oil_change',
    performed_at: '2026-01-03',
    odometer_km: 1250,
    cost: 15,
    vendor: null,
    notes: null,
    items: [{ name: 'Oil', cost: 15 }],
  })
  await repo.createReminder(vehicle.id, {
    service_type: 'oil_change',
    interval_days: 365,
    interval_km: null,
  })
  return vehicle
}

function uploadFetcher(): Fetcher {
  return async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    if (method === 'GET' && url.includes('/api/v1/vehicles?status=all')) {
      return jsonResponse({ items: [] })
    }
    if (method === 'POST' && url.endsWith('/api/v1/vehicles')) {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      return jsonResponse(
        {
          ...body,
          archived_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        201,
      )
    }
    const vehicleId = vehicleIdFromUrl(url)
    if (method === 'POST' && url.endsWith('/archive')) {
      return jsonResponse(
        {
          id: vehicleId,
          name: 'Local car',
          make: 'Honda',
          model: 'Civic',
          year: 2020,
          license_plate: null,
          starting_odometer_km: 1000,
          notes: null,
          archived_at: '2026-02-01T00:00:00Z',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-02-01T00:00:00Z',
        },
        200,
      )
    }
    if (method === 'POST' && url.endsWith('/fill-ups')) {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      return jsonResponse(
        {
          ...body,
          vehicle_id: vehicleId,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        201,
      )
    }
    if (method === 'POST' && url.endsWith('/maintenance')) {
      const body = JSON.parse(String(init?.body)) as {
        items?: Array<{ name: string; cost: number }>
      } & Record<string, unknown>
      return jsonResponse(
        {
          ...body,
          vehicle_id: vehicleId,
          items: (body.items ?? []).map((item, index) => ({
            id: `server-item-${index}`,
            ...item,
          })),
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        201,
      )
    }
    if (method === 'POST' && url.endsWith('/maintenance-reminders')) {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      return jsonResponse(
        {
          ...body,
          vehicle_id: vehicleId,
          baseline_at: body.baseline_at ?? '2026-01-01',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        201,
      )
    }
    return jsonResponse({ detail: 'unexpected request' }, 500)
  }
}

describe('linkWorkspace apply', () => {
  it('carries device-only evidence into the pending account upload queue', async () => {
    const vehicle = await seedWorkspace()
    const blob = new Blob(['%PDF-1.7\nlocal receipt'], {
      type: 'application/pdf',
    })
    const attachment = await saveAttachment({
      vehicleId: vehicle.id,
      entityType: 'vehicle',
      entityId: vehicle.id,
      kind: 'document',
      filename: 'receipt.pdf',
      caption: null,
      mimeType: 'application/pdf',
      blob,
      sha256: await sha256Hex(blob),
      width: null,
      height: null,
      thumbnail: null,
    })
    expect(attachment.sync_state).toBe('local')
    vi.stubGlobal('fetch', vi.fn(uploadFetcher()))

    const run = await linkWorkspace()
    await finishWorkspaceLink('user-1', run.serverRecords)

    const accountDb = await openLocalDatabase(accountDatabaseName('user-1'))
    expect(await accountDb.count('attachments')).toBe(1)
    expect(await accountDb.get('attachments', attachment.id)).toMatchObject({
      sync_state: 'pending',
      filename: 'receipt.pdf',
    })
    expect(await accountDb.count('attachment_files')).toBe(1)
    const localDb = await openLocalDatabase(localDatabaseName())
    expect(await localDb.count('attachments')).toBe(1)
  })

  it('uploads all entity types, seeds the account DB, and keeps local data', async () => {
    const vehicle = await seedWorkspace()
    const fetchMock = vi.fn(uploadFetcher())
    vi.stubGlobal('fetch', fetchMock)

    const run = await linkWorkspace()

    expect(run.created).toEqual({
      vehicles: 1,
      fillUps: 1,
      maintenance: 1,
      reminders: 1,
    })
    expect(run.alreadyOnAccount).toEqual({
      vehicles: 0,
      fillUps: 0,
      maintenance: 0,
      reminders: 0,
    })
    expect(run.skips).toHaveLength(0)
    expect(vehicle.id).toBeTruthy()

    await finishWorkspaceLink('user-1', run.serverRecords)

    const accountDb = await openLocalDatabase(accountDatabaseName('user-1'))
    expect(await accountDb.count('vehicles')).toBe(1)
    expect(await accountDb.count('fill_ups')).toBe(1)
    expect(await accountDb.count('maintenance')).toBe(1)
    expect(await accountDb.count('reminders')).toBe(1)

    const localDb = await openLocalDatabase(localDatabaseName())
    expect(await localDb.count('vehicles')).toBe(1)
    expect(await localDb.get('meta', 'linked_account_id')).toMatchObject({
      value: 'user-1',
    })
    expect(await localDb.count('outbox')).toBe(0)
  })

  it('creates and then archives an archived local vehicle', async () => {
    const vehicle = await repo.createVehicle({
      name: 'Archived car',
      make: 'Honda',
      model: 'Civic',
      year: 2020,
      license_plate: null,
      starting_odometer_km: 1000,
      notes: null,
    })
    await repo.archiveVehicle(vehicle.id)
    const fetchMock = vi.fn(uploadFetcher())
    vi.stubGlobal('fetch', fetchMock)

    const run = await linkWorkspace()

    expect(run.created.vehicles).toBe(1)
    expect(run.serverRecords.vehicles.get(vehicle.id)?.archived_at).toBeTruthy()
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith('/archive') &&
          (init as RequestInit | undefined)?.method === 'POST',
      ),
    ).toBe(true)
  })

  it('is idempotent when the account already has the same UUIDs', async () => {
    await seedWorkspace()
    vi.stubGlobal('fetch', vi.fn(uploadFetcher()))

    const first = await linkWorkspace()
    await finishWorkspaceLink('user-1', first.serverRecords)

    const serverVehicle = Array.from(first.serverRecords.vehicles.values())[0]
    const serverFillUp = Array.from(first.serverRecords.fillUps.values())[0]
    const serverMaintenance = Array.from(
      first.serverRecords.maintenance.values(),
    )[0]
    const serverReminder = Array.from(first.serverRecords.reminders.values())[0]

    let postCalls = 0
    const replayFetcher: Fetcher = async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (method !== 'GET') {
        postCalls += 1
      }
      if (url.includes('/api/v1/vehicles?status=all')) {
        return jsonResponse({ items: [serverVehicle] })
      }
      if (url.endsWith('/fill-ups')) {
        return jsonResponse({ items: [serverFillUp] })
      }
      if (url.endsWith('/maintenance')) {
        return jsonResponse({ items: [serverMaintenance] })
      }
      if (url.endsWith('/maintenance-reminders')) {
        return jsonResponse({ items: [serverReminder] })
      }
      return jsonResponse({ detail: 'unexpected request' }, 500)
    }
    vi.stubGlobal('fetch', vi.fn(replayFetcher))

    const second = await linkWorkspace()

    expect(second.created).toEqual({
      vehicles: 0,
      fillUps: 0,
      maintenance: 0,
      reminders: 0,
    })
    expect(second.alreadyOnAccount).toEqual({
      vehicles: 1,
      fillUps: 1,
      maintenance: 1,
      reminders: 1,
    })
    expect(second.skips).toHaveLength(0)
    expect(postCalls).toBe(0)
  })

  it('aborts on a server failure and leaves the local workspace intact', async () => {
    await seedWorkspace()
    const aborter: Fetcher = async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (method === 'GET' && url.includes('status=all')) {
        return jsonResponse({ items: [] })
      }
      return jsonResponse({ detail: 'Server exploded' }, 500)
    }
    vi.stubGlobal('fetch', vi.fn(aborter))

    await expect(linkWorkspace()).rejects.toBeTruthy()

    const localDb = await openLocalDatabase(localDatabaseName())
    expect(await localDb.count('vehicles')).toBe(1)
    expect(await localDb.count('outbox')).toBeGreaterThan(0)
  })
})
