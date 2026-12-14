import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/api/sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/sync')>()
  return { ...actual, resolveConflict: vi.fn() }
})

import { ApiError } from '../src/api/client'
import { resolveConflict, type ConflictResolution } from '../src/api/sync'
import { setCurrentUserId } from '../src/auth/session'
import {
  applyConflictResolution,
  resolveConflictBatch,
} from '../src/data/conflict-resolution'
import { enqueueOp, listOutbox, setOutboxStatus } from '../src/offline/queue'
import {
  accountDatabaseName,
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  resetSyncReadyCache,
  SYNC_READY_KEY,
  writeSyncMeta,
} from '../src/local/sync-meta'
import type {
  LocalFillUp,
  LocalMaintenanceRecord,
  LocalReminder,
  LocalVehicle,
  SyncConflict,
} from '../src/local/types'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { queryClient } from '../src/query-client'

const USER_ID = 'user-1'
const DB_NAME = accountDatabaseName(USER_ID)
const VEHICLE_ID = '11111111-1111-1111-1111-111111111111'
const FILL_UP_ID = '22222222-2222-2222-2222-222222222222'
const MAINTENANCE_ID = '33333333-3333-3333-3333-333333333333'
const REMINDER_ID = '44444444-4444-4444-4444-444444444444'

const NOW = '2026-12-10T09:00:00Z'

function vehicleRow(overrides: Partial<LocalVehicle> = {}): LocalVehicle {
  return {
    id: VEHICLE_ID,
    name: 'Device car',
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: NOW,
    updated_at: NOW,
    server_revision: 3,
    sync_state: 'conflict',
    ...overrides,
  }
}

function conflict(overrides: Partial<SyncConflict> = {}): SyncConflict {
  return {
    id: 'conflict-1',
    entity: 'vehicle',
    entity_id: VEHICLE_ID,
    vehicle_id: VEHICLE_ID,
    action: 'update',
    base_revision: 2,
    server_revision: 3,
    server_deleted: false,
    incoming_deleted: false,
    server_payload: { name: 'Server car' },
    incoming_payload: { name: 'Device car' },
    status: 'open',
    resolution: null,
    resolved_at: null,
    created_at: NOW,
    ...overrides,
  }
}

function resolvedConflict(overrides: Partial<SyncConflict> = {}): SyncConflict {
  return conflict({
    status: 'resolved',
    resolution: 'local',
    resolved_at: NOW,
    ...overrides,
  })
}

/** The API's conflict type narrows payloads to JSON objects. */
function apiConflict(
  overrides: Partial<SyncConflict> = {},
): ConflictResolution['conflict'] {
  return resolvedConflict(overrides) as unknown as ConflictResolution['conflict']
}

function resolution(
  overrides: Partial<ConflictResolution> = {},
): ConflictResolution {
  return {
    conflict: apiConflict(),
    record: {
      id: VEHICLE_ID,
      name: 'Device car',
      make: 'Honda',
      model: 'Civic',
      year: 2020,
      license_plate: null,
      starting_odometer_km: 1000,
      notes: null,
      archived_at: null,
      created_at: NOW,
      updated_at: NOW,
      server_revision: 9,
    },
    deleted: false,
    revision: 9,
    ...overrides,
  }
}

beforeEach(async () => {
  vi.mocked(resolveConflict).mockReset()
  await deleteAllLocalDatabases()
  resetSyncReadyCache()
  localStorage.clear()
  saveWorkspaceMode('account')
  setCurrentUserId(USER_ID)
  await writeSyncMeta(SYNC_READY_KEY, true, DB_NAME)
})

afterEach(async () => {
  vi.restoreAllMocks()
  clearWorkspaceMode()
  setCurrentUserId(null)
  resetSyncReadyCache()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('applyConflictResolution', () => {
  it('applies the kept record, clears the conflict state, mirrors the resolution, and invalidates', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('vehicles', vehicleRow())
    await db.put('conflicts', conflict())
    const invalidate = vi
      .spyOn(queryClient, 'invalidateQueries')
      .mockResolvedValue(undefined)
    const localWrite = vi.fn()
    window.addEventListener('odojournal:local-write', localWrite)

    try {
      await applyConflictResolution(conflict(), resolution())
    } finally {
      window.removeEventListener('odojournal:local-write', localWrite)
    }

    expect(await db.get('vehicles', VEHICLE_ID)).toMatchObject({
      name: 'Device car',
      server_revision: 9,
      sync_state: 'synced',
    })
    expect(await db.get('conflicts', 'conflict-1')).toMatchObject({
      status: 'resolved',
      resolution: 'local',
    })
    expect(await db.count('outbox')).toBe(0)
    expect(localWrite).not.toHaveBeenCalled()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vehicles'] })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['fill-ups', 'list', VEHICLE_ID],
    })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['maintenance', 'list', VEHICLE_ID],
    })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['reminders', 'list', VEHICLE_ID],
    })
  })

  it('removes a deleted vehicle and its child rows locally', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('vehicles', vehicleRow())
    await db.put('fill_ups', {
      id: FILL_UP_ID,
      vehicle_id: VEHICLE_ID,
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1200,
      volume_l: 40,
      price_per_liter: 1.5,
      is_partial: false,
      station: null,
      notes: null,
      created_at: NOW,
      updated_at: NOW,
      server_revision: 4,
      sync_state: 'synced',
    } satisfies LocalFillUp)
    await db.put('maintenance', {
      id: MAINTENANCE_ID,
      vehicle_id: VEHICLE_ID,
      service_type: 'oil_change',
      service_types: ['oil_change'],
      performed_at: '2026-12-02',
      odometer_km: 1300,
      cost: 80,
      vendor: null,
      notes: null,
      items: [],
      created_at: NOW,
      updated_at: NOW,
      server_revision: 5,
      sync_state: 'synced',
    } satisfies LocalMaintenanceRecord)
    await db.put('reminders', {
      id: REMINDER_ID,
      vehicle_id: VEHICLE_ID,
      service_type: 'oil_change',
      interval_days: 365,
      interval_km: null,
      due_on: null,
      baseline_at: '2026-01-01',
      baseline_odometer_km: 1000,
      created_at: NOW,
      updated_at: NOW,
      server_revision: 6,
      sync_state: 'synced',
    } satisfies LocalReminder)
    await db.put('conflicts', conflict())

    vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)

    await applyConflictResolution(
      conflict(),
      resolution({
        conflict: apiConflict({ resolution: 'server' }),
        record: null,
        deleted: true,
        revision: 10,
      }),
    )

    expect(await db.get('vehicles', VEHICLE_ID)).toBeUndefined()
    expect(await db.get('fill_ups', FILL_UP_ID)).toBeUndefined()
    expect(await db.get('maintenance', MAINTENANCE_ID)).toBeUndefined()
    expect(await db.get('reminders', REMINDER_ID)).toBeUndefined()
    expect(await db.get('conflicts', 'conflict-1')).toMatchObject({
      status: 'resolved',
      resolution: 'server',
    })
  })

  it('copies a re-quarantined fill-up into the local row state', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('fill_ups', {
      id: FILL_UP_ID,
      vehicle_id: VEHICLE_ID,
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1200,
      volume_l: 40,
      price_per_liter: 1.5,
      is_partial: false,
      station: null,
      notes: null,
      created_at: NOW,
      updated_at: NOW,
      server_revision: 3,
      sync_state: 'conflict',
    } satisfies LocalFillUp)
    await db.put(
      'conflicts',
      conflict({
        entity: 'fill_up',
        entity_id: FILL_UP_ID,
        vehicle_id: VEHICLE_ID,
        server_payload: { odometer_km: 1200 },
        incoming_payload: { odometer_km: 900 },
      }),
    )

    vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)

    await applyConflictResolution(
      conflict({
        entity: 'fill_up',
        entity_id: FILL_UP_ID,
        vehicle_id: VEHICLE_ID,
      }),
      resolution({
        conflict: apiConflict({
          entity: 'fill_up',
          entity_id: FILL_UP_ID,
          vehicle_id: VEHICLE_ID,
        }),
        record: {
          id: FILL_UP_ID,
          vehicle_id: VEHICLE_ID,
          filled_at: '2026-12-01T10:00:00',
          odometer_km: 900,
          volume_l: 40,
          price_per_liter: 1.5,
          is_partial: false,
          station: null,
          notes: null,
          created_at: NOW,
          updated_at: NOW,
          server_revision: 8,
          quarantined_at: NOW,
          quarantine_reason: 'This fill-up breaks the odometer order.',
        },
        revision: 8,
      }),
    )

    expect(await db.get('fill_ups', FILL_UP_ID)).toMatchObject({
      odometer_km: 900,
      quarantined_at: NOW,
      quarantine_reason: 'This fill-up breaks the odometer order.',
      sync_state: 'quarantined',
    })
  })
})

describe('resolveConflictBatch', () => {
  it('applies successful resolutions and leaves stale conflicts open', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('vehicles', vehicleRow({ sync_state: 'conflict' }))
    const first = conflict({ id: 'conflict-a' })
    const second = conflict({ id: 'conflict-b' })
    await db.put('conflicts', first)
    await db.put('conflicts', second)
    vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)
    vi.mocked(resolveConflict).mockImplementation(async (id) => {
      if (id === 'conflict-b') {
        throw new ApiError(409, 'The server record changed.')
      }
      return resolution({
        conflict: apiConflict({ id: 'conflict-a', resolution: 'server' }),
      })
    })

    const summary = await resolveConflictBatch([first, second], 'server')

    expect(summary.resolved.map((entry) => entry.conflict.id)).toEqual([
      'conflict-a',
    ])
    expect(summary.failures).toEqual([
      {
        conflict: second,
        reason: 'stale',
        detail: 'The server record changed.',
      },
    ])
    expect(await db.get('conflicts', 'conflict-a')).toMatchObject({
      status: 'resolved',
      resolution: 'server',
    })
    expect(await db.get('conflicts', 'conflict-b')).toMatchObject({
      status: 'open',
    })
  })

  it('stops after a network failure and marks the rest unattempted', async () => {
    vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)
    const conflicts = Array.from({ length: 6 }, (_, index) =>
      conflict({ id: `conflict-${index}` }),
    )
    vi.mocked(resolveConflict).mockRejectedValue(
      new ApiError(0, 'Could not reach the server.'),
    )

    const summary = await resolveConflictBatch(conflicts, 'server')

    expect(summary.stopped).toBe(true)
    expect(resolveConflict).toHaveBeenCalledTimes(4)
    expect(summary.failures).toHaveLength(6)
    expect(
      summary.failures.filter(
        (failure) =>
          failure.detail === 'Not attempted after the connection was lost.',
      ),
    ).toHaveLength(2)
  })

  it('requeues blocked children when a vehicle conflict is resolved from the detail screen', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('vehicles', vehicleRow({ sync_state: 'conflict' }))
    const vehicleConflict = conflict({ id: 'conflict-vehicle' })
    await db.put('conflicts', vehicleConflict)
    await enqueueOp(
      {
        id: 'op-reminder',
        kind: 'create-reminder',
        vehicleId: VEHICLE_ID,
        body: {
          id: REMINDER_ID,
          service_type: 'oil_change',
          interval_days: 365,
          interval_km: null,
          due_on: null,
          baseline_at: '2026-01-01',
          baseline_odometer_km: 1000,
        },
      },
      { databaseName: DB_NAME },
    )
    await setOutboxStatus(
      'op-reminder',
      'failed',
      { attempts: 1, last_error: 'access_revoked' },
      DB_NAME,
    )
    vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)

    await applyConflictResolution(
      vehicleConflict,
      resolution({
        conflict: apiConflict({
          id: 'conflict-vehicle',
          resolution: 'local',
        }),
        record: {
          id: VEHICLE_ID,
          name: 'Device car',
          make: 'Honda',
          model: 'Civic',
          year: 2020,
          license_plate: null,
          starting_odometer_km: 1000,
          notes: null,
          archived_at: null,
          created_at: NOW,
          updated_at: NOW,
          server_revision: 9,
        },
        deleted: false,
        revision: 9,
      }),
    )

    const outbox = await listOutbox(DB_NAME)
    expect(
      outbox.find((record) => record.id === 'op-reminder')?.status,
    ).toBe('pending')
  })

  it('requeues access_revoked operations after keeping a vehicle locally', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('vehicles', vehicleRow({ sync_state: 'conflict' }))
    const vehicleConflict = conflict({ id: 'conflict-vehicle' })
    await db.put('conflicts', vehicleConflict)
    await enqueueOp(
      {
        id: 'op-child',
        kind: 'create-fill-up',
        vehicleId: VEHICLE_ID,
        body: {
          id: FILL_UP_ID,
          filled_at: '2026-12-01T10:00:00',
          odometer_km: 1200,
          volume_l: 40,
          price_per_liter: 1.5,
          is_partial: false,
          station: null,
          notes: null,
        },
      },
      { databaseName: DB_NAME },
    )
    await setOutboxStatus(
      'op-child',
      'failed',
      { attempts: 1, last_error: 'access_revoked' },
      DB_NAME,
    )
    vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)
    vi.mocked(resolveConflict).mockResolvedValue(
      resolution({
        conflict: apiConflict({
          id: 'conflict-vehicle',
          resolution: 'local',
        }),
        record: {
          id: VEHICLE_ID,
          name: 'Device car',
          make: 'Honda',
          model: 'Civic',
          year: 2020,
          license_plate: null,
          starting_odometer_km: 1000,
          notes: null,
          archived_at: null,
          created_at: NOW,
          updated_at: NOW,
          server_revision: 9,
        },
        deleted: false,
        revision: 9,
      }),
    )

    const summary = await resolveConflictBatch([vehicleConflict], 'local')

    expect(summary.retriedOperations).toBe(1)
    const outbox = await listOutbox(DB_NAME)
    expect(
      outbox.find((record) => record.id === 'op-child')?.status,
    ).toBe('pending')
  })
})
