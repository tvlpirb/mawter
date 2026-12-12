import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Vehicle } from '../src/api/vehicles'
import { setCurrentUserId } from '../src/auth/session'
import * as repo from '../src/data/repository'
import {
  accountDatabaseName,
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import type { OfflineOp } from '../src/local/types'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { enqueueOp } from '../src/offline/queue'

const USER_ID = 'user-1'
const DB_NAME = accountDatabaseName(USER_ID)
const VEHICLE_ID = '11111111-1111-1111-1111-111111111111'

const serverVehicle: Vehicle = {
  id: VEHICLE_ID,
  name: 'Server name',
  make: 'Honda',
  model: 'Civic',
  year: 2020,
  license_plate: null,
  starting_odometer_km: 1000,
  notes: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
  server_revision: 2,
}

const localVehicle = {
  ...serverVehicle,
  name: 'Local edit',
  sync_state: 'pending' as const,
}

beforeEach(async () => {
  await deleteAllLocalDatabases()
  saveWorkspaceMode('account')
  setCurrentUserId(USER_ID)
})

afterEach(async () => {
  clearWorkspaceMode()
  setCurrentUserId(null)
  await deleteAllLocalDatabases()
})

describe('server mirrors', () => {
  it('does not overwrite a pending local row with API data', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('vehicles', localVehicle)
    await enqueueOp(
      {
        id: 'op-edit',
        kind: 'update-vehicle',
        vehicleId: VEHICLE_ID,
        body: { name: 'Local edit' },
      },
      { baseRevision: 1 },
    )

    await repo.mirrorVehicles([serverVehicle])

    expect(await db.get('vehicles', VEHICLE_ID)).toMatchObject({
      name: 'Local edit',
      sync_state: 'pending',
    })
  })

  it('does not resurrect a row with a queued delete', async () => {
    const db = await openLocalDatabase(DB_NAME)
    const deleteOp: OfflineOp = {
      id: 'op-delete',
      kind: 'delete-vehicle',
      vehicleId: VEHICLE_ID,
    }
    await enqueueOp(deleteOp, { baseRevision: 1 })

    await repo.mirrorVehicles([serverVehicle])

    expect(await db.get('vehicles', VEHICLE_ID)).toBeUndefined()
  })
})
