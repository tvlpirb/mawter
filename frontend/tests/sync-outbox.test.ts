import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { setCurrentUserId } from '../src/auth/session'
import {
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import type { OfflineOp } from '../src/local/types'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import {
  enqueueOp,
  listOutbox,
  pendingCount,
  resetSendingOps,
} from '../src/offline/queue'

const vehicleId = '11111111-1111-1111-1111-111111111111'
const fillUpId = '22222222-2222-2222-2222-222222222222'

function createVehicleOp(id: string): OfflineOp {
  return {
    id,
    kind: 'create-vehicle',
    body: {
      id: vehicleId,
      name: 'Car',
      make: 'Honda',
      model: 'Civic',
      year: 2020,
      license_plate: null,
      starting_odometer_km: 1000,
      notes: null,
    },
  }
}

function createFillUpOp(id: string): OfflineOp {
  return {
    id,
    kind: 'create-fill-up',
    vehicleId,
    body: {
      id: fillUpId,
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1200,
      volume_l: 40,
      price_per_liter: 1.5,
      is_partial: false,
      station: null,
      notes: null,
    },
  }
}

beforeEach(async () => {
  await deleteAllLocalDatabases()
  saveWorkspaceMode('account')
  setCurrentUserId('user-1')
})

afterEach(async () => {
  clearWorkspaceMode()
  setCurrentUserId(null)
  await deleteAllLocalDatabases()
})

describe('outbox coalescing', () => {
  it('collapses create plus update into the create', async () => {
    await enqueueOp(createVehicleOp('a'))
    await enqueueOp(
      {
        id: 'b',
        kind: 'update-vehicle',
        vehicleId,
        body: { name: 'Renamed' },
      },
      { baseRevision: null },
    )

    const records = await listOutbox()
    expect(records).toHaveLength(1)
    expect(records[0].action).toBe('create')
    expect(records[0].base_revision).toBeNull()
  })

  it('collapses update plus update and keeps the earliest base revision', async () => {
    await enqueueOp(
      { id: 'a', kind: 'update-vehicle', vehicleId, body: { name: 'One' } },
      { baseRevision: 4 },
    )
    await enqueueOp(
      { id: 'b', kind: 'update-vehicle', vehicleId, body: { name: 'Two' } },
      { baseRevision: 9 },
    )

    const records = await listOutbox()
    expect(records).toHaveLength(1)
    expect(records[0].action).toBe('update')
    expect(records[0].base_revision).toBe(4)
  })

  it('turns update plus delete into a delete with the earliest base', async () => {
    await enqueueOp(
      { id: 'a', kind: 'update-vehicle', vehicleId, body: { name: 'One' } },
      { baseRevision: 4 },
    )
    await enqueueOp(
      { id: 'b', kind: 'delete-vehicle', vehicleId },
      { baseRevision: 9 },
    )

    const records = await listOutbox()
    expect(records).toHaveLength(1)
    expect(records[0].action).toBe('delete')
    expect(records[0].base_revision).toBe(4)
  })

  it('turns create plus delete into a delete, never nothing', async () => {
    await enqueueOp(createFillUpOp('a'))
    await enqueueOp(
      { id: 'b', kind: 'delete-fill-up', vehicleId, fillUpId },
      { baseRevision: null },
    )

    const records = await listOutbox()
    expect(records).toHaveLength(1)
    expect(records[0].action).toBe('delete')
    expect(records[0].entity).toBe('fill_up')
    expect(records[0].entity_id).toBe(fillUpId)
    expect(records[0].base_revision).toBeNull()
  })

  it('keeps archive then delete as two ops so the server can archive first', async () => {
    await enqueueOp(
      { id: 'a', kind: 'archive-vehicle', vehicleId },
      { baseRevision: 3, snapshot: { id: vehicleId, name: 'Car' } },
    )
    await enqueueOp(
      { id: 'b', kind: 'delete-vehicle', vehicleId },
      { baseRevision: 3 },
    )

    const records = await listOutbox()
    expect(records.map((record) => record.action)).toEqual([
      'archive',
      'delete',
    ])
    expect(records[0]?.snapshot).toMatchObject({ id: vehicleId })
  })

  it('keeps a field edit made after an archive as a separate op', async () => {
    await enqueueOp(
      { id: 'a', kind: 'archive-vehicle', vehicleId },
      { baseRevision: 3 },
    )
    await enqueueOp(
      { id: 'b', kind: 'update-vehicle', vehicleId, body: { name: 'Edited' } },
      { baseRevision: 3 },
    )

    const records = await listOutbox()
    expect(records.map((record) => record.action)).toEqual([
      'archive',
      'update',
    ])
  })

  it('does not merge a new create after a delete', async () => {
    await enqueueOp(
      { id: 'a', kind: 'delete-fill-up', vehicleId, fillUpId },
      { baseRevision: 3 },
    )
    await enqueueOp(createFillUpOp('b'))

    const records = await listOutbox()
    expect(records.map((record) => record.action)).toEqual([
      'delete',
      'create',
    ])
  })

  it('records entity metadata and the base revision', async () => {
    await enqueueOp(
      { id: 'a', kind: 'update-fill-up', vehicleId, fillUpId, body: {} },
      { baseRevision: 12 },
    )

    const [record] = await listOutbox()
    expect(record).toMatchObject({
      entity: 'fill_up',
      entity_id: fillUpId,
      vehicle_id: vehicleId,
      action: 'update',
      base_revision: 12,
      status: 'pending',
      attempts: 0,
      last_error: null,
      syncable: true,
    })
    expect(await pendingCount()).toBe(1)
  })
})

describe('outbox crash recovery', () => {
  it('returns sending operations to pending', async () => {
    await enqueueOp(createVehicleOp('a'))
    const [record] = await listOutbox()
    const db = await openLocalDatabase()
    await db.put('outbox', { ...record, status: 'sending' })

    await resetSendingOps()

    const [recovered] = await listOutbox()
    expect(recovered.status).toBe('pending')
  })

  it('keeps local-mode operations non-syncable', async () => {
    saveWorkspaceMode('local')
    await enqueueOp(createVehicleOp('a'))
    const [record] = await listOutbox()
    expect(record.syncable).toBe(false)
  })
})
