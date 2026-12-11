import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { setCurrentUserId } from '../src/auth/session'
import { createFillUp, updateFillUp } from '../src/data/repository'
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
import type { LocalVehicle } from '../src/local/types'
import { clearWorkspaceMode, saveWorkspaceMode } from '../src/local/workspace'
import { listOutbox } from '../src/offline/queue'
import {
  SESSION_KEY,
  beginDraftSession,
  cleanupAbandonedDrafts,
  clearDraftSession,
  keepTutorialDrafts,
  readTutorialDrafts,
  removeTutorialDrafts,
} from '../src/walkthrough/drafts'

const USER_ID = 'user-walkthrough'
const DB_NAME = accountDatabaseName(USER_ID)
const VEHICLE_ID = '11111111-1111-1111-1111-111111111111'
const FILL_UP_ID = '22222222-2222-2222-2222-222222222222'
const NOW = '2026-12-11T09:00:00Z'

function vehicle(): LocalVehicle {
  return {
    id: VEHICLE_ID,
    name: 'Tour car',
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: NOW,
    updated_at: NOW,
    server_revision: 1,
    sync_state: 'synced',
  }
}

async function createDraftFillUp(): Promise<void> {
  await createFillUp(VEHICLE_ID, {
    id: FILL_UP_ID,
    filled_at: '2026-12-01T10:00:00',
    odometer_km: 1200,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
  })
}

beforeEach(async () => {
  clearDraftSession()
  await deleteAllLocalDatabases()
  resetSyncReadyCache()
  localStorage.clear()
  sessionStorage.clear()
  saveWorkspaceMode('account')
  setCurrentUserId(USER_ID)
  await writeSyncMeta(SYNC_READY_KEY, true, DB_NAME)
  const db = await openLocalDatabase(DB_NAME)
  await db.put('vehicles', vehicle())
})

afterEach(async () => {
  clearDraftSession()
  clearWorkspaceMode()
  setCurrentUserId(null)
  resetSyncReadyCache()
  localStorage.clear()
  sessionStorage.clear()
  await deleteAllLocalDatabases()
})

describe('tutorial drafts', () => {
  it('writes a tutorial create locally without an outbox operation', async () => {
    beginDraftSession(DB_NAME)

    await createDraftFillUp()

    expect(await listOutbox(DB_NAME)).toHaveLength(0)
    const db = await openLocalDatabase(DB_NAME)
    expect(await db.get('fill_ups', FILL_UP_ID)).toBeTruthy()
    expect(readTutorialDrafts()).toEqual([
      { entity: 'fill_up', id: FILL_UP_ID, vehicleId: VEHICLE_ID },
    ])
  })

  it('removes drafts without creating server work', async () => {
    beginDraftSession(DB_NAME)
    await createDraftFillUp()

    const removed = await removeTutorialDrafts()

    expect(removed).toBe(1)
    const db = await openLocalDatabase(DB_NAME)
    expect(await db.get('fill_ups', FILL_UP_ID)).toBeUndefined()
    expect(await listOutbox(DB_NAME)).toHaveLength(0)
    expect(readTutorialDrafts()).toEqual([])
  })

  it('keeps drafts by queueing their creates', async () => {
    beginDraftSession(DB_NAME)
    await createDraftFillUp()

    const kept = await keepTutorialDrafts()

    expect(kept).toBe(1)
    const outbox = await listOutbox(DB_NAME)
    expect(
      outbox.filter(
        (record) => record.entity === 'fill_up' && record.action === 'create',
      ),
    ).toHaveLength(1)
    const db = await openLocalDatabase(DB_NAME)
    expect(await db.get('fill_ups', FILL_UP_ID)).toBeTruthy()
  })

  it('cleans a persisted session left by an abandoned tour', async () => {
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
      server_revision: 1,
      sync_state: 'synced',
    })
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        databaseName: DB_NAME,
        drafts: [
          { entity: 'fill_up', id: FILL_UP_ID, vehicleId: VEHICLE_ID },
        ],
      }),
    )

    const removed = await cleanupAbandonedDrafts()

    expect(removed).toBe(1)
    expect(await db.get('fill_ups', FILL_UP_ID)).toBeUndefined()
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('does not treat an edit as a draft', async () => {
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
      server_revision: 1,
      sync_state: 'synced',
    })
    beginDraftSession(DB_NAME)

    await updateFillUp(VEHICLE_ID, FILL_UP_ID, { notes: 'changed' })

    expect(readTutorialDrafts()).toEqual([])
  })
})
