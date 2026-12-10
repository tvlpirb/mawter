import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatMoney } from '../src/currency'
import {
  buildConflictDiff,
  conflictLabel,
  resolutionLabel,
} from '../src/data/conflict-diff'
import * as repo from '../src/data/repository'
import { setCurrentUserId } from '../src/auth/session'
import {
  accountDatabaseName,
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  resetSyncReadyCache,
  SYNC_RETENTION_CUTOFF_KEY,
  writeSyncMeta,
} from '../src/local/sync-meta'
import type { SyncConflict } from '../src/local/types'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { formatOdometer, formatVolume } from '../src/units'

const OPTIONS = { units: 'metric' as const, symbol: '$' as const }
const IMPERIAL = { units: 'imperial' as const, symbol: '$' as const }

function vehiclePayload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: 'Server car',
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    ...overrides,
  }
}

function conflict(overrides: Partial<SyncConflict> = {}): SyncConflict {
  return {
    id: 'conflict-1',
    entity: 'vehicle',
    entity_id: 'vehicle-1',
    vehicle_id: 'vehicle-1',
    action: 'update',
    base_revision: 1,
    server_revision: 2,
    server_deleted: false,
    incoming_deleted: false,
    server_payload: vehiclePayload(),
    incoming_payload: vehiclePayload(),
    status: 'open',
    resolution: null,
    resolved_at: null,
    created_at: '2026-12-10T09:00:00Z',
    ...overrides,
  }
}

function field(
  diff: ReturnType<typeof buildConflictDiff>,
  key: string,
) {
  const found = diff.fields.find((entry) => entry.key === key)
  if (!found) {
    throw new Error(`missing field ${key}`)
  }
  return found
}

describe('buildConflictDiff', () => {
  it('marks changed vehicle fields and formats absent values', () => {
    const diff = buildConflictDiff(
      conflict({
        server_payload: vehiclePayload({ name: 'Server car', notes: null }),
        incoming_payload: vehiclePayload({
          name: 'Device car',
          license_plate: 'ABC-123',
        }),
      }),
      OPTIONS,
    )

    expect(field(diff, 'name')).toMatchObject({
      server: 'Server car',
      local: 'Device car',
      changed: true,
    })
    expect(field(diff, 'license_plate')).toMatchObject({
      server: '—',
      local: 'ABC-123',
      changed: true,
    })
    expect(field(diff, 'notes')).toMatchObject({
      server: '—',
      local: '—',
      changed: false,
    })
    expect(field(diff, 'make').changed).toBe(false)
    expect(diff.serverDeleted).toBe(false)
    expect(diff.localDeleted).toBe(false)
  })

  it('treats a missing field and an explicit null as the same absence', () => {
    const server = vehiclePayload()
    delete (server as { notes?: unknown }).notes
    const diff = buildConflictDiff(
      conflict({
        server_payload: server,
        incoming_payload: vehiclePayload({ notes: null }),
      }),
      OPTIONS,
    )
    expect(field(diff, 'notes').changed).toBe(false)
  })

  it('compares values strictly instead of coercing them', () => {
    const diff = buildConflictDiff(
      conflict({
        server_payload: vehiclePayload({ year: 2020 }),
        incoming_payload: vehiclePayload({ year: '2020' }),
      }),
      OPTIONS,
    )
    expect(field(diff, 'year')).toMatchObject({
      server: '2020',
      local: '2020',
      changed: true,
    })
  })

  it('presents a deleted side as a whole-column state', () => {
    const diff = buildConflictDiff(
      conflict({
        server_deleted: true,
        server_payload: null,
        incoming_payload: vehiclePayload({ name: 'Device car' }),
      }),
      OPTIONS,
    )

    expect(diff.serverDeleted).toBe(true)
    expect(diff.localDeleted).toBe(false)
    expect(diff.fields.every((entry) => entry.changed === false)).toBe(true)
    expect(field(diff, 'name')).toMatchObject({
      server: '—',
      local: 'Device car',
    })
  })

  it('treats an incoming deletion as a deleted local side', () => {
    const diff = buildConflictDiff(
      conflict({
        incoming_deleted: true,
        incoming_payload: null,
      }),
      OPTIONS,
    )
    expect(diff.serverDeleted).toBe(false)
    expect(diff.localDeleted).toBe(true)
    expect(field(diff, 'name').local).toBe('—')
  })

  it('formats fill-up quantities, booleans, and imperial units', () => {
    const metric = buildConflictDiff(
      conflict({
        entity: 'fill_up',
        server_payload: {
          filled_at: '2026-12-01T10:00:00',
          odometer_km: 1234.5,
          volume_l: 42.3,
          price_per_liter: 1.5,
          is_partial: true,
          station: null,
          notes: null,
        },
        incoming_payload: {
          filled_at: '2026-12-01T10:00:00',
          odometer_km: 1234.5,
          volume_l: 42.3,
          price_per_liter: 1.5,
          is_partial: false,
          station: 'Shell',
          notes: 'Top-up',
        },
      }),
      OPTIONS,
    )

    expect(field(metric, 'odometer_km').server).toBe(
      formatOdometer(1234.5, 'metric'),
    )
    expect(field(metric, 'volume_l').server).toBe(formatVolume(42.3, 'metric'))
    expect(field(metric, 'price_per_liter').server).toContain('/l')
    expect(field(metric, 'is_partial')).toMatchObject({
      server: 'Yes',
      local: 'No',
      changed: true,
    })
    expect(field(metric, 'station')).toMatchObject({
      server: '—',
      local: 'Shell',
      changed: true,
    })
    expect(field(metric, 'notes').multiline).toBe(true)

    const imperial = buildConflictDiff(
      conflict({
        entity: 'fill_up',
        server_payload: {
          filled_at: '2026-12-01T10:00:00',
          odometer_km: 1609.344,
          volume_l: 3.785411784,
          price_per_liter: 1.5,
          is_partial: false,
          station: null,
          notes: null,
        },
        incoming_payload: {},
      }),
      IMPERIAL,
    )
    expect(field(imperial, 'odometer_km').server).toBe(
      formatOdometer(1609.344, 'imperial'),
    )
    expect(field(imperial, 'volume_l').server).toBe(
      formatVolume(3.785411784, 'imperial'),
    )
    expect(field(imperial, 'price_per_liter').server).toContain('/gal')
  })

  it('formats maintenance service types and item rows as ordered lists', () => {
    const diff = buildConflictDiff(
      conflict({
        entity: 'maintenance',
        server_payload: {
          service_type: 'oil_change',
          service_types: ['oil_change', 'oil_filter'],
          performed_at: '2026-12-02',
          odometer_km: 1300,
          cost: 80,
          vendor: 'Garage',
          notes: null,
          items: [
            { name: 'Oil', cost: 60 },
            { name: 'Filter', cost: 20 },
          ],
        },
        incoming_payload: {
          service_type: 'oil_change',
          service_types: ['oil_change', 'oil_filter'],
          performed_at: '2026-12-02',
          odometer_km: 1300,
          cost: 80,
          vendor: 'Garage',
          notes: null,
          items: [
            { name: 'Filter', cost: 20 },
            { name: 'Oil', cost: 60 },
          ],
        },
      }),
      OPTIONS,
    )

    expect(field(diff, 'service_type').server).toBe('Oil change')
    expect(field(diff, 'service_types').server).toBe('Oil change + Oil filter')
    expect(field(diff, 'items').server).toBe(
      `Oil — ${formatMoney(60, '$')}\nFilter — ${formatMoney(20, '$')}`,
    )
    expect(field(diff, 'items').multiline).toBe(true)
    // Same items in a different order are a real change.
    expect(field(diff, 'items').changed).toBe(true)
    expect(field(diff, 'vendor').changed).toBe(false)
  })

  it('formats reminder intervals and nullable dates', () => {
    const diff = buildConflictDiff(
      conflict({
        entity: 'reminder',
        server_payload: {
          service_type: 'oil_change',
          interval_days: 365,
          interval_km: 1609.344,
          due_on: null,
          baseline_at: '2026-01-01',
          baseline_odometer_km: 1000,
        },
        incoming_payload: {
          service_type: 'oil_change',
          interval_days: 365,
          interval_km: 1609.344,
          due_on: null,
          baseline_at: '2026-01-01',
          baseline_odometer_km: 1000,
        },
      }),
      IMPERIAL,
    )

    expect(field(diff, 'service_type').server).toBe('Oil change')
    expect(field(diff, 'interval_days').server).toBe('365 days')
    expect(field(diff, 'interval_km').server).toBe(
      formatOdometer(1609.344, 'imperial'),
    )
    expect(field(diff, 'due_on').server).toBe('—')
    expect(diff.fields.every((entry) => entry.changed === false)).toBe(true)
  })

  it('labels conflicts and resolutions consistently', () => {
    expect(conflictLabel(conflict())).toBe('Edit Vehicle')
    expect(
      conflictLabel(conflict({ entity: 'fill_up', action: 'delete' })),
    ).toBe('Delete Fill-up')
    expect(resolutionLabel('server')).toBe('Kept server')
    expect(resolutionLabel('local')).toBe('Kept this device')
  })
})

describe('resolved conflict retention', () => {
  const USER_ID = 'user-1'
  const DB_NAME = accountDatabaseName(USER_ID)

  beforeEach(async () => {
    await deleteAllLocalDatabases()
    resetSyncReadyCache()
    localStorage.clear()
    saveWorkspaceMode('account')
    setCurrentUserId(USER_ID)
  })

  afterEach(async () => {
    clearWorkspaceMode()
    setCurrentUserId(null)
    resetSyncReadyCache()
    localStorage.clear()
    await deleteAllLocalDatabases()
  })

  it('keeps rows inside the server cutoff and prunes older rows', async () => {
    const now = Date.now()
    const cutoff = new Date(now - 24 * 60 * 60 * 1000).toISOString()
    await writeSyncMeta(SYNC_RETENTION_CUTOFF_KEY, cutoff, DB_NAME)

    const db = await openLocalDatabase(DB_NAME)
    await db.put(
      'conflicts',
      conflict({
        id: 'recent',
        status: 'resolved',
        resolution: 'local',
        resolved_at: new Date(now - 60 * 60 * 1000).toISOString(),
      }),
    )
    await db.put(
      'conflicts',
      conflict({
        id: 'expired',
        status: 'resolved',
        resolution: 'server',
        resolved_at: new Date(now - 48 * 60 * 60 * 1000).toISOString(),
      }),
    )
    await db.put('conflicts', conflict({ id: 'still-open' }))

    const resolved = await repo.readResolvedConflicts(DB_NAME)
    expect(resolved.map((entry) => entry.id)).toEqual(['recent'])
    expect(await db.get('conflicts', 'expired')).toBeUndefined()
    expect(await db.get('conflicts', 'still-open')).toBeDefined()
  })

  it('keeps every resolved row when no cutoff has been stored yet', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put(
      'conflicts',
      conflict({
        id: 'older',
        status: 'resolved',
        resolution: 'server',
        resolved_at: '2026-01-01T00:00:00Z',
      }),
    )
    const resolved = await repo.readResolvedConflicts(DB_NAME)
    expect(resolved.map((entry) => entry.id)).toEqual(['older'])
  })
})
