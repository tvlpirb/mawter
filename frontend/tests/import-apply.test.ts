import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { setCurrentUserId } from '../src/auth/session'
import { applyImport } from '../src/import-export/apply'
import {
  deleteAllLocalDatabases,
  localDatabaseName,
  openLocalDatabase,
} from '../src/local/db'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'

const VEHICLE_GUID = '11111111-1111-1111-1111-111111111111'
const FILL_UP_GUID = '22222222-2222-2222-2222-222222222222'

beforeEach(async () => {
  await deleteAllLocalDatabases()
  localStorage.clear()
  saveWorkspaceMode('local')
  setCurrentUserId(null)
})

afterEach(async () => {
  clearWorkspaceMode()
  setCurrentUserId(null)
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('applyImport', () => {
  it('reports the vehicle and fill-up ids it touched for conflict review', async () => {
    const summary = await applyImport([
      {
        guid: VEHICLE_GUID,
        name: 'Imported car',
        make: 'Honda',
        model: 'Civic',
        year: 2020,
        plate: null,
        notes: null,
        active: true,
        fillUps: [
          {
            guid: FILL_UP_GUID,
            filledAt: '2026-12-01T10:00:00',
            odometerKm: 1200,
            volumeL: 40,
            pricePerLiter: 1.5,
            isPartial: false,
            station: null,
            notes: null,
          },
        ],
      },
    ])

    expect(summary.entityIds).toEqual([VEHICLE_GUID, FILL_UP_GUID])
    const db = await openLocalDatabase(localDatabaseName())
    expect(await db.get('vehicles', VEHICLE_GUID)).toMatchObject({
      name: 'Imported car',
      sync_state: 'local',
    })
    expect(await db.get('fill_ups', FILL_UP_GUID)).toMatchObject({
      vehicle_id: VEHICLE_GUID,
      sync_state: 'local',
    })
  })
})
