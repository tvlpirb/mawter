import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type {
  PullParams,
  PushOperation,
  PushResult,
  SyncConflict,
  SyncPullResponse,
  SyncPushResponse,
} from '../src/api/sync'
import { setCurrentUserId } from '../src/auth/session'
import {
  createSyncEngine,
  type SyncEngine,
  type SyncEngineApi,
} from '../src/data/sync-engine'
import { deleteAllLocalDatabases, openLocalDatabase } from '../src/local/db'
import type {
  LocalFillUp,
  LocalVehicle,
  OutboxRecord,
  SyncEntity,
} from '../src/local/types'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { enqueueOp } from '../src/offline/queue'

const USER_ID = 'user-1'
const DEVICE_A = 'odojournal.test.device-a'
const DEVICE_B = 'odojournal.test.device-b'
const VEHICLE_ID = '11111111-1111-1111-1111-111111111111'
const FILL_UP_A = '22222222-2222-2222-2222-222222222222'
const FILL_UP_B = '33333333-3333-3333-3333-333333333333'

type ServerRow = {
  revision: number
  deleted: boolean
  vehicle_id: string | null
  payload: Record<string, unknown> | null
}

/**
 * A small stateful sync peer implementing the parts of the contract the
 * multi-client scenarios need: creates, updates, tombstones, and conflicts.
 */
class FakeServer {
  private rows = new Map<string, ServerRow>()
  private counter = 0
  private conflicts: SyncConflict[] = []
  pullCalls = 0
  pushCalls = 0

  private key(entity: SyncEntity, id: string): string {
    return `${entity}:${id}`
  }

  private scope(): string[] {
    return Array.from(this.rows.entries())
      .filter(([key, row]) => key.startsWith('vehicle:') && !row.deleted)
      .map(([key]) => key.slice('vehicle:'.length))
  }

  private conflict(
    operation: PushOperation,
    server: ServerRow | undefined,
  ): SyncConflict {
    const existing = this.conflicts.find(
      (conflict) =>
        conflict.entity === operation.entity &&
        conflict.entity_id === operation.entity_id &&
        conflict.status === 'open',
    )
    const conflict: SyncConflict = {
      id: existing?.id ?? `conflict-${this.conflicts.length + 1}`,
      entity: operation.entity,
      entity_id: operation.entity_id,
      vehicle_id: operation.vehicle_id,
      action: operation.action,
      base_revision: operation.base_revision,
      server_revision: server?.revision ?? null,
      server_deleted: server?.deleted ?? false,
      incoming_deleted: operation.action === 'delete',
      server_payload: server?.payload ?? null,
      incoming_payload: operation.payload,
      status: 'open',
      resolution: null,
      resolved_at: null,
      created_at: new Date().toISOString(),
    }
    if (existing) {
      Object.assign(existing, conflict)
      return existing
    }
    this.conflicts.push(conflict)
    return conflict
  }

  private store(
    operation: PushOperation,
    previous?: ServerRow,
  ): Record<string, unknown> {
    this.counter += 1
    const revision = this.counter
    const now = new Date().toISOString()
    const vehicleId =
      operation.entity === 'vehicle' ? operation.entity_id : operation.vehicle_id
    const payload: Record<string, unknown> = {
      id: operation.entity_id,
      ...(operation.entity === 'vehicle' ? {} : { vehicle_id: vehicleId }),
      ...(operation.payload ?? {}),
      ...(operation.entity === 'vehicle'
        ? {
            archived_at:
              operation.action === 'archive'
                ? now
                : operation.action === 'restore'
                  ? null
                  : (previous?.payload?.archived_at ?? null),
          }
        : {
            quarantined_at: previous?.payload?.quarantined_at ?? null,
            quarantine_reason: previous?.payload?.quarantine_reason ?? null,
          }),
      created_at: (previous?.payload?.created_at as string | undefined) ?? now,
      updated_at: now,
      server_revision: revision,
    }
    this.rows.set(this.key(operation.entity, operation.entity_id), {
      revision,
      deleted: operation.action === 'delete',
      vehicle_id: vehicleId,
      payload: operation.action === 'delete' ? null : payload,
    })
    return payload
  }

  pull = async (params: PullParams = {}): Promise<SyncPullResponse> => {
    this.pullCalls += 1
    const cursor = params.cursor ?? 0
    const scope = this.scope()
    const changes = Array.from(this.rows.entries())
      .filter(([, row]) => row.revision > cursor)
      .sort((a, b) => a[1].revision - b[1].revision)
      .filter(([key]) => {
        const entity = key.split(':')[0] as SyncEntity
        return entity === 'vehicle' || !key.startsWith('vehicle:')
      })
      .map(([key, row]) => {
        const [entity, id] = key.split(':') as [SyncEntity, string]
        return {
          entity,
          id,
          vehicle_id: entity === 'vehicle' ? id : row.vehicle_id,
          revision: row.revision,
          deleted: row.deleted,
          payload: row.payload,
        }
      })
      .filter((change) => change.entity !== 'vehicle' || !change.deleted)
    return {
      changes,
      next_cursor: changes.length
        ? changes[changes.length - 1].revision
        : cursor,
      has_more: false,
      access_version: 1,
      scope,
      reset_required: false,
      conflicts: this.conflicts.filter((conflict) => conflict.status === 'open'),
      resolved_conflicts: [],
      retention_cutoff: new Date(Date.now() + 86_400_000).toISOString(),
    }
  }

  push = async (operations: PushOperation[]): Promise<SyncPushResponse> => {
    this.pushCalls += 1
    const results: PushResult[] = operations.map((operation) => {
      const key = this.key(operation.entity, operation.entity_id)
      const current = this.rows.get(key)
      const base = {
        operation_id: operation.operation_id,
        entity: operation.entity,
        entity_id: operation.entity_id,
      }
      if (operation.action === 'create') {
        if (current && !current.deleted) {
          if (
            JSON.stringify(current.payload) === JSON.stringify(operation.payload)
          ) {
            return {
              ...base,
              status: 'duplicate',
              code: null,
              message: null,
              record: current.payload,
              revision: current.revision,
              conflict: null,
            }
          }
          return {
            ...base,
            status: 'conflict',
            code: null,
            message: null,
            record: null,
            revision: current.revision,
            conflict: this.conflict(operation, current),
          }
        }
        if (current?.deleted) {
          return {
            ...base,
            status: 'conflict',
            code: null,
            message: null,
            record: null,
            revision: current.revision,
            conflict: this.conflict(operation, current),
          }
        }
        return {
          ...base,
          status: 'applied',
          code: null,
          message: null,
          record: this.store(operation),
          revision: this.counter,
          conflict: null,
        }
      }
      if (!current || current.deleted) {
        return {
          ...base,
          status: 'rejected',
          code: 'missing_record',
          message: 'Missing',
          record: null,
          revision: null,
          conflict: null,
        }
      }
      if (
        operation.action !== 'delete' &&
        operation.base_revision !== current.revision
      ) {
        return {
          ...base,
          status: 'conflict',
          code: null,
          message: null,
          record: null,
          revision: current.revision,
          conflict: this.conflict(operation, current),
        }
      }
      return {
        ...base,
        status: 'applied',
        code: null,
        message: null,
        record: this.store(operation, current),
        revision: this.counter,
        conflict: null,
      }
    })
    return { results }
  }

  api: SyncEngineApi = { pull: this.pull, push: this.push }
}

function nowISO(): string {
  return new Date().toISOString()
}

function localVehicle(name = 'Shared car'): LocalVehicle {
  return {
    id: VEHICLE_ID,
    name,
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: nowISO(),
    updated_at: nowISO(),
    sync_state: 'pending',
  }
}

function localFillUp(id: string, odometerKm: number): LocalFillUp {
  return {
    id,
    vehicle_id: VEHICLE_ID,
    filled_at: '2026-12-01T10:00:00',
    odometer_km: odometerKm,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: nowISO(),
    updated_at: nowISO(),
    sync_state: 'pending',
  }
}

function createVehicleOp() {
  return {
    id: 'op-vehicle',
    kind: 'create-vehicle' as const,
    body: {
      id: VEHICLE_ID,
      name: 'Shared car',
      make: 'Honda',
      model: 'Civic',
      year: 2020,
      license_plate: null,
      starting_odometer_km: 1000,
      notes: null,
    },
  }
}

function createFillUpOp(id: string) {
  return {
    id: `op-${id}`,
    kind: 'create-fill-up' as const,
    vehicleId: VEHICLE_ID,
    body: {
      id,
      filled_at: '2026-12-01T10:00:00',
      odometer_km: id === FILL_UP_A ? 1200 : 1500,
      volume_l: 40,
      price_per_liter: 1.5,
      is_partial: false,
      station: null,
      notes: null,
    },
  }
}

async function putRow(
  databaseName: string,
  store: 'vehicles' | 'fill_ups',
  row: LocalVehicle | LocalFillUp,
): Promise<void> {
  const db = await openLocalDatabase(databaseName)
  await db.put(store, row)
}

async function getVehicle(databaseName: string): Promise<LocalVehicle> {
  const db = await openLocalDatabase(databaseName)
  return db.get('vehicles', VEHICLE_ID) as Promise<LocalVehicle>
}

async function fillUpIds(databaseName: string): Promise<string[]> {
  const db = await openLocalDatabase(databaseName)
  return (await db.getAll('fill_ups')).map((fillUp) => fillUp.id).sort()
}

let engines: SyncEngine[] = []

function makeEngine(
  server: FakeServer,
  databaseName: string,
): SyncEngine {
  const engine = createSyncEngine({
    userId: USER_ID,
    databaseName,
    api: server.api,
    intervalMs: 1_000_000,
  })
  engines.push(engine)
  return engine
}

beforeEach(async () => {
  await deleteAllLocalDatabases()
  saveWorkspaceMode('account')
  setCurrentUserId(USER_ID)
})

afterEach(async () => {
  engines.forEach((engine) => engine.stop())
  engines = []
  clearWorkspaceMode()
  setCurrentUserId(null)
  await deleteAllLocalDatabases()
})

describe('two devices on one account', () => {
  it('keeps separate offline fill-ups and turns a same-record edit into a conflict', async () => {
    const server = new FakeServer()
    const deviceA = makeEngine(server, DEVICE_A)
    const deviceB = makeEngine(server, DEVICE_B)

    // Device A creates the shared vehicle; device B pulls it.
    await putRow(DEVICE_A, 'vehicles', localVehicle())
    await enqueueOp(createVehicleOp(), { databaseName: DEVICE_A })
    await deviceA.syncNow()
    await deviceB.syncNow()
    const vehicleOnB = await getVehicle(DEVICE_B)
    expect(vehicleOnB.name).toBe('Shared car')
    expect(vehicleOnB.server_revision).toBeGreaterThan(0)

    // Both devices add a fill-up while offline, then sync in turn.
    await putRow(DEVICE_A, 'fill_ups', localFillUp(FILL_UP_A, 1200))
    await enqueueOp(createFillUpOp(FILL_UP_A), { databaseName: DEVICE_A })
    await putRow(DEVICE_B, 'fill_ups', localFillUp(FILL_UP_B, 1500))
    await enqueueOp(createFillUpOp(FILL_UP_B), { databaseName: DEVICE_B })

    await deviceA.syncNow()
    await deviceB.syncNow()
    await deviceA.syncNow()

    expect(await fillUpIds(DEVICE_A)).toEqual([FILL_UP_A, FILL_UP_B])
    expect(await fillUpIds(DEVICE_B)).toEqual([FILL_UP_A, FILL_UP_B])

    // Same-record edits on both devices: the first applies, the second is a
    // manual conflict with both versions retained.
    const revision = (await getVehicle(DEVICE_A)).server_revision
    const vehicleA = await getVehicle(DEVICE_A)
    const vehicleB = await getVehicle(DEVICE_B)
    await putRow(DEVICE_A, 'vehicles', { ...vehicleA, name: 'Named on A' })
    await enqueueOp(
      { id: 'op-a-name', kind: 'update-vehicle', vehicleId: VEHICLE_ID, body: {} },
      { databaseName: DEVICE_A, baseRevision: revision },
    )
    await putRow(DEVICE_B, 'vehicles', { ...vehicleB, name: 'Named on B' })
    await enqueueOp(
      { id: 'op-b-name', kind: 'update-vehicle', vehicleId: VEHICLE_ID, body: {} },
      { databaseName: DEVICE_B, baseRevision: revision },
    )

    await deviceA.syncNow()
    await deviceB.syncNow()

    const conflicted = await getVehicle(DEVICE_B)
    expect(conflicted.name).toBe('Named on B')
    expect(conflicted.sync_state).toBe('conflict')

    const dbB = await openLocalDatabase(DEVICE_B)
    const conflicts = (await dbB.getAll('conflicts')) as SyncConflict[]
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({
      entity: 'vehicle',
      entity_id: VEHICLE_ID,
      server_payload: { name: 'Named on A' },
      incoming_payload: { name: 'Named on B' },
      status: 'open',
    })

    // The conflict is server-owned, so device A sees it on its next pull.
    await deviceA.syncNow()
    const dbA = await openLocalDatabase(DEVICE_A)
    expect(await dbA.get('conflicts', conflicts[0].id)).toMatchObject({
      status: 'open',
    })

    // The server kept the first edit and did not overwrite it.
    expect(server.pushCalls).toBeGreaterThanOrEqual(3)
    const [row] = (await dbA.getAll('vehicles')) as LocalVehicle[]
    expect(row.name).toBe('Named on A')
    expect(
      ((await dbA.getAll('outbox')) as OutboxRecord[]).every(
        (record) => record.status !== 'pending',
      ),
    ).toBe(true)
  })
})
