import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDB } from 'idb'

import { setCurrentUserId } from '../src/auth/session'
import * as repo from '../src/data/repository'
import {
  ALL_STORES,
  closeLocalDatabase,
  currentDatabaseName,
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import { clearWorkspaceMode, saveWorkspaceMode } from '../src/local/workspace'
import { listOutbox, pendingCount } from '../src/offline/queue'
import { runSync } from '../src/offline/sync'

const vehicleInput = {
  name: 'Daily driver',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: null,
  starting_odometer_km: 1000,
  notes: null,
}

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

describe('local database schema', () => {
  it('creates every entity, outbox, sync, and attachment store', async () => {
    const db = await openLocalDatabase()
    expect(db.version).toBe(2)
    expect(Array.from(db.objectStoreNames).sort()).toEqual(
      [...ALL_STORES].sort(),
    )
  })

  it('upgrades a version 1 database without losing records', async () => {
    const name = currentDatabaseName()
    const legacy = await openDB(name, 1, {
      upgrade(db) {
        const vehicles = db.createObjectStore('vehicles', { keyPath: 'id' })
        vehicles.createIndex('by_updated', 'updated_at')
        const fillUps = db.createObjectStore('fill_ups', { keyPath: 'id' })
        fillUps.createIndex('by_vehicle', 'vehicle_id')
        const maintenance = db.createObjectStore('maintenance', {
          keyPath: 'id',
        })
        maintenance.createIndex('by_vehicle', 'vehicle_id')
        const reminders = db.createObjectStore('reminders', {
          keyPath: 'id',
        })
        reminders.createIndex('by_vehicle', 'vehicle_id')
        const outbox = db.createObjectStore('outbox', {
          keyPath: 'seq',
          autoIncrement: true,
        })
        outbox.createIndex('by_created', 'created_at')
        db.createObjectStore('meta', { keyPath: 'key' })
        db.createObjectStore('conflicts', { keyPath: 'id' })
        db.createObjectStore('quarantine', { keyPath: 'id' })
      },
    })
    await legacy.put('vehicles', {
      id: 'legacy-vehicle',
      name: 'Legacy car',
      make: 'Toyota',
      model: 'Corolla',
      year: 2019,
      license_plate: null,
      starting_odometer_km: 500,
      notes: null,
      archived_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      sync_state: 'local',
    })
    legacy.close()

    const db = await openLocalDatabase(name)
    expect(db.version).toBe(2)
    expect(Array.from(db.objectStoreNames)).toEqual(
      expect.arrayContaining(['attachments', 'attachment_files']),
    )
    expect(await db.get('vehicles', 'legacy-vehicle')).toMatchObject({
      name: 'Legacy car',
    })
  })
})

describe('local workspace repository', () => {
  it('persists vehicles, fill-ups, maintenance, and reminders without API calls', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const vehicle = await repo.createVehicle(vehicleInput)
    const fillUp = await repo.createFillUp(vehicle.id, {
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1234.5,
      volume_l: 42.3,
      price_per_liter: 1.799,
      is_partial: false,
      station: 'Shell',
      notes: null,
    })
    const maintenance = await repo.createMaintenance(vehicle.id, {
      service_type: 'oil_change',
      service_types: ['oil_change', 'oil_filter'],
      performed_at: '2026-12-02',
      odometer_km: 1300,
      cost: 80,
      vendor: 'Garage',
      notes: null,
      items: [{ name: 'Oil', cost: 60 }],
    })
    const reminder = await repo.createReminder(vehicle.id, {
      service_type: 'oil_change',
      interval_days: 365,
      interval_km: null,
    })

    expect(await repo.listVehicles()).toHaveLength(1)
    expect(await repo.getVehicle(vehicle.id)).toMatchObject({
      name: 'Daily driver',
      sync_state: 'local',
    })

    const fillUps = await repo.listFillUps(vehicle.id)
    expect(fillUps).toHaveLength(1)
    // Canonical metric quantities are stored unchanged.
    expect(fillUps[0]).toMatchObject({
      id: fillUp.id,
      odometer_km: 1234.5,
      volume_l: 42.3,
      price_per_liter: 1.799,
    })

    const records = await repo.listMaintenance(vehicle.id)
    expect(records[0]).toMatchObject({
      id: maintenance.id,
      service_types: ['oil_change', 'oil_filter'],
      items: [{ name: 'Oil', cost: 60 }],
    })

    const reminders = await repo.listReminders(vehicle.id)
    expect(reminders[0]).toMatchObject({
      id: reminder.id,
      interval_days: 365,
      baseline_at: expect.any(String),
    })

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('updates, archives, restores, and cascade-deletes locally', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const vehicle = await repo.createVehicle(vehicleInput)
    await repo.createFillUp(vehicle.id, {
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1200,
      volume_l: 40,
      price_per_liter: 1.5,
      is_partial: false,
      station: null,
      notes: null,
    })
    await repo.createMaintenance(vehicle.id, {
      service_type: 'tires',
      performed_at: '2026-12-02',
      odometer_km: 1250,
      cost: null,
      vendor: null,
      notes: null,
    })
    await repo.createReminder(vehicle.id, {
      service_type: 'tires',
      interval_days: null,
      interval_km: 10000,
    })

    const updated = await repo.updateVehicle(vehicle.id, { name: 'Renamed' })
    expect(updated.name).toBe('Renamed')

    await repo.archiveVehicle(vehicle.id)
    expect(await repo.listVehicles('active')).toHaveLength(0)
    expect(await repo.listVehicles('archived')).toHaveLength(1)

    await repo.restoreVehicle(vehicle.id)
    expect(await repo.listVehicles('active')).toHaveLength(1)

    await repo.deleteVehicle(vehicle.id)
    expect(await repo.listVehicles('all')).toHaveLength(0)
    expect(await repo.listFillUps(vehicle.id)).toHaveLength(0)
    expect(await repo.listMaintenance(vehicle.id)).toHaveLength(0)
    expect(await repo.listReminders(vehicle.id)).toHaveLength(0)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('survives closing and reopening the database', async () => {
    const vehicle = await repo.createVehicle(vehicleInput)
    await repo.createFillUp(vehicle.id, {
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1400,
      volume_l: 38,
      price_per_liter: 1.6,
      is_partial: true,
      station: null,
      notes: null,
    })

    await closeLocalDatabase()

    const vehicles = await repo.listVehicles()
    expect(vehicles).toHaveLength(1)
    expect(vehicles[0]?.id).toBe(vehicle.id)
    expect(await repo.listFillUps(vehicle.id)).toHaveLength(1)
  })
})

describe('local workspace outbox', () => {
  it('appends every local write in order and marks it non-syncable', async () => {
    const vehicle = await repo.createVehicle(vehicleInput)
    await repo.createFillUp(vehicle.id, {
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 1500,
      volume_l: 40,
      price_per_liter: 1.5,
      is_partial: false,
      station: null,
      notes: null,
    })

    const records = await listOutbox()
    expect(records.map((record) => record.op.kind)).toEqual([
      'create-vehicle',
      'create-fill-up',
    ])
    expect(records.every((record) => record.syncable === false)).toBe(true)
    expect(await pendingCount()).toBe(2)
  })

  it('never replays local writes against the API', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await repo.createVehicle(vehicleInput)
    expect(await runSync()).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await pendingCount()).toBe(1)
  })
})
