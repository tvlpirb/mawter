import { describe, expect, it } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { MaintenanceReminder } from '../src/api/reminders'
import type { Vehicle } from '../src/api/vehicles'
import {
  buildLinkPlan,
  maintenancePayload,
  reminderPayload,
  type AccountSnapshot,
  type AccountVehicleData,
  type LocalSnapshot,
} from '../src/data/workspace-link'
import type {
  LocalFillUp,
  LocalMaintenanceRecord,
  LocalReminder,
  LocalVehicle,
  OutboxRecord,
} from '../src/local/types'

const now = '2026-01-01T00:00:00Z'

function localVehicle(overrides: Partial<LocalVehicle> = {}): LocalVehicle {
  return {
    id: 'v1',
    name: 'Car',
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: now,
    updated_at: now,
    sync_state: 'local',
    ...overrides,
  }
}

function localFillUp(overrides: Partial<LocalFillUp> = {}): LocalFillUp {
  return {
    id: 'f1',
    vehicle_id: 'v1',
    filled_at: '2026-01-01T10:00:00',
    odometer_km: 1100,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: now,
    updated_at: now,
    sync_state: 'local',
    ...overrides,
  }
}

function localMaintenance(
  overrides: Partial<LocalMaintenanceRecord> = {},
): LocalMaintenanceRecord {
  return {
    id: 'm1',
    vehicle_id: 'v1',
    service_type: 'oil_change',
    service_types: ['oil_change'],
    performed_at: '2026-01-01',
    odometer_km: 1100,
    cost: 15,
    vendor: null,
    notes: null,
    items: [{ id: 'm1-item-0', name: 'Oil', cost: 15 }],
    created_at: now,
    updated_at: now,
    sync_state: 'local',
    ...overrides,
  }
}

function localReminder(
  overrides: Partial<LocalReminder> = {},
): LocalReminder {
  return {
    id: 'r1',
    vehicle_id: 'v1',
    service_type: 'oil_change',
    interval_days: 365,
    interval_km: null,
    due_on: null,
    baseline_at: '2026-01-01',
    baseline_odometer_km: 1000,
    created_at: now,
    updated_at: now,
    sync_state: 'local',
    ...overrides,
  }
}

function apiVehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 'v1',
    name: 'Car',
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}

function apiFillUp(overrides: Partial<FillUp> = {}): FillUp {
  return {
    id: 'f1',
    vehicle_id: 'v1',
    filled_at: '2026-01-01T10:00:00',
    odometer_km: 1100,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}

function apiMaintenance(
  overrides: Partial<MaintenanceRecord> = {},
): MaintenanceRecord {
  return {
    id: 'm1',
    vehicle_id: 'v1',
    service_type: 'oil_change',
    service_types: ['oil_change'],
    performed_at: '2026-01-01',
    odometer_km: 1100,
    cost: 15,
    vendor: null,
    notes: null,
    items: [{ id: 'srv-m1-item-0', name: 'Oil', cost: 15 }],
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}

function apiReminder(
  overrides: Partial<MaintenanceReminder> = {},
): MaintenanceReminder {
  return {
    id: 'r1',
    vehicle_id: 'v1',
    service_type: 'oil_change',
    interval_days: 365,
    interval_km: null,
    due_on: null,
    baseline_at: '2026-01-01',
    baseline_odometer_km: 1000,
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}

function snapshot(overrides: Partial<LocalSnapshot> = {}): LocalSnapshot {
  return {
    vehicles: [],
    fillUps: [],
    maintenance: [],
    reminders: [],
    outbox: [],
    ...overrides,
  }
}

function account(
  vehicles: Vehicle[],
  matchedData: Record<string, Partial<AccountVehicleData>> = {},
  unwritable: string[] = [],
): AccountSnapshot {
  const matched = new Map<string, AccountVehicleData>()
  for (const [vehicleId, data] of Object.entries(matchedData)) {
    const vehicle = vehicles.find((entry) => entry.id === vehicleId)
    if (!vehicle) {
      continue
    }
    matched.set(vehicleId, {
      vehicle,
      fillUps: [],
      maintenance: [],
      reminders: [],
      ...data,
    })
  }
  return {
    vehicles,
    matched,
    unwritableVehicleIds: new Set(unwritable),
  }
}

function outboxCreate(vehicleId: string): OutboxRecord {
  return {
    id: `op-${vehicleId}`,
    op: {
      id: `op-${vehicleId}`,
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
    },
    created_at: now,
    syncable: false,
    entity: 'vehicle',
    entity_id: vehicleId,
    vehicle_id: vehicleId,
    action: 'create',
    base_revision: null,
    attempts: 0,
    last_error: null,
    status: 'pending',
  }
}

describe('buildLinkPlan classification', () => {
  it('adds new UUIDs and keeps matching account records as-is', () => {
    const local = snapshot({
      vehicles: [localVehicle({ id: 'v1' }), localVehicle({ id: 'v2' })],
      fillUps: [
        localFillUp({ id: 'f1', vehicle_id: 'v1' }),
        localFillUp({
          id: 'f2',
          vehicle_id: 'v1',
          filled_at: '2026-01-02T10:00:00',
          odometer_km: 1200,
        }),
        localFillUp({
          id: 'f3',
          vehicle_id: 'v2',
          filled_at: '2026-01-03T10:00:00',
          odometer_km: 1300,
        }),
      ],
      maintenance: [
        localMaintenance({ id: 'm1' }),
        localMaintenance({ id: 'm2', performed_at: '2026-01-02' }),
      ],
      reminders: [
        localReminder({ id: 'r1' }),
        localReminder({
          id: 'r2',
          service_type: 'tires',
          interval_days: 180,
        }),
      ],
    })
    const accountSnapshot = account([apiVehicle({ id: 'v1' })], {
      v1: {
        fillUps: [apiFillUp({ id: 'f1' })],
        maintenance: [apiMaintenance({ id: 'm1' })],
        reminders: [apiReminder({ id: 'r1' })],
      },
    })

    const plan = buildLinkPlan(local, accountSnapshot)

    expect(plan.local).toEqual({
      vehicles: 2,
      fillUps: 3,
      maintenance: 2,
      reminders: 2,
    })
    expect(plan.willAdd.vehicles).toBe(1)
    expect(plan.willAdd.fillUps).toBe(2)
    expect(plan.willAdd.maintenance).toBe(1)
    expect(plan.willAdd.reminders).toBe(1)
    expect(plan.alreadyOnAccount).toEqual({
      vehicles: 1,
      fillUps: 1,
      maintenance: 1,
      reminders: 1,
    })
    expect(plan.accountVehicles).toBe(1)
    expect(plan.accountOnMatchedVehicles).toEqual({
      vehicles: 1,
      fillUps: 1,
      maintenance: 1,
      reminders: 1,
    })
    expect(plan.skips).toHaveLength(0)
  })

  it('classifies children of a read-only shared vehicle as staying local', () => {
    const local = snapshot({
      vehicles: [localVehicle({ id: 'v1' })],
      fillUps: [localFillUp({ id: 'f1' })],
      maintenance: [localMaintenance({ id: 'm1' })],
      reminders: [localReminder({ id: 'r1' })],
    })
    const accountSnapshot = account(
      [apiVehicle({ id: 'v1' })],
      {},
      ['v1'],
    )

    const plan = buildLinkPlan(local, accountSnapshot)

    expect(plan.willAdd).toEqual({
      vehicles: 0,
      fillUps: 0,
      maintenance: 0,
      reminders: 0,
    })
    expect(plan.skips.map((entry) => entry.reason)).toEqual([
      'vehicle_not_writable',
      'vehicle_not_writable',
      'vehicle_not_writable',
    ])
  })
})

describe('fill-up ordering simulation', () => {
  it('keeps only a strictly increasing local sequence', () => {
    const local = snapshot({
      vehicles: [localVehicle()],
      fillUps: [
        localFillUp({ id: 'a', odometer_km: 1000 }),
        localFillUp({
          id: 'b',
          filled_at: '2026-01-02T10:00:00',
          odometer_km: 900,
        }),
        localFillUp({ id: 'c', odometer_km: 1000 }),
        localFillUp({
          id: 'd',
          filled_at: '2026-01-03T10:00:00Z',
          odometer_km: 1300,
        }),
      ],
    })

    const plan = buildLinkPlan(local, account([]))

    expect(plan.willAdd.fillUps).toBe(1)
    expect(plan.fillUpsToCreate.map((entry) => entry.id)).toEqual(['a'])
    expect(plan.skips.map((entry) => entry.reason).sort()).toEqual([
      'duplicate_key',
      'invalid_fill_up',
      'odometer_order',
    ])
  })

  it('interleaves new rows with the account sequence', () => {
    const local = snapshot({
      vehicles: [localVehicle()],
      fillUps: [
        localFillUp({
          id: 'before',
          filled_at: '2026-01-04T10:00:00',
          odometer_km: 1500,
        }),
        localFillUp({
          id: 'too-high',
          filled_at: '2026-01-04T12:00:00',
          odometer_km: 2500,
        }),
        localFillUp({
          id: 'after',
          filled_at: '2026-01-06T10:00:00',
          odometer_km: 2100,
        }),
      ],
    })
    const accountSnapshot = account([apiVehicle()], {
      v1: {
        fillUps: [
          apiFillUp({
            id: 'server',
            filled_at: '2026-01-05T10:00:00',
            odometer_km: 2000,
          }),
        ],
      },
    })

    const plan = buildLinkPlan(local, accountSnapshot)

    expect(plan.fillUpsToCreate.map((entry) => entry.id)).toEqual([
      'before',
      'after',
    ])
    expect(plan.skips).toHaveLength(1)
    expect(plan.skips[0]).toMatchObject({
      entity: 'fill_up',
      id: 'too-high',
      reason: 'odometer_order',
    })
  })
})

describe('reminder planning', () => {
  it('deduplicates local service types and lets the account win', () => {
    const local = snapshot({
      vehicles: [localVehicle()],
      reminders: [
        localReminder({
          id: 'newer',
          service_type: 'oil_change',
          updated_at: '2026-02-01T00:00:00Z',
        }),
        localReminder({
          id: 'older',
          service_type: 'oil_change',
          updated_at: '2026-01-01T00:00:00Z',
        }),
        localReminder({ id: 'tires', service_type: 'tires', interval_days: 90 }),
      ],
    })
    const accountSnapshot = account([apiVehicle()], {
      v1: {
        reminders: [apiReminder({ id: 'server-tires', service_type: 'tires' })],
      },
    })

    const plan = buildLinkPlan(local, accountSnapshot)

    expect(plan.remindersToCreate.map((entry) => entry.id)).toEqual(['newer'])
    expect(plan.covered.reminders).toBe(2)
    expect(plan.skips.map((entry) => entry.reason).sort()).toEqual([
      'account_reminder',
      'duplicate_local_reminder',
    ])
  })

  it('sends explicit baseline fields and strips local ids', () => {
    const reminder = localReminder({
      baseline_at: '2025-06-01',
      baseline_odometer_km: 900,
    })

    expect(reminderPayload(reminder)).toEqual({
      id: 'r1',
      service_type: 'oil_change',
      interval_days: 365,
      interval_km: null,
      due_on: null,
      baseline_at: '2025-06-01',
      baseline_odometer_km: 900,
    })
  })
})

describe('maintenance planning', () => {
  it('whitelists fields, strips item ids, and orders service types', () => {
    const record = localMaintenance({
      service_types: ['oil_filter', 'oil_change'],
      items: [
        { id: 'local-1', name: 'Oil', cost: 10 },
        { id: 'local-2', name: 'Filter', cost: 5 },
      ],
      cost: 15,
    })

    expect(maintenancePayload(record)).toEqual({
      id: 'm1',
      service_type: 'oil_change',
      service_types: ['oil_change', 'oil_filter'],
      performed_at: '2026-01-01',
      odometer_km: 1100,
      cost: 15,
      vendor: null,
      notes: null,
      items: [
        { name: 'Oil', cost: 10 },
        { name: 'Filter', cost: 5 },
      ],
    })
  })

  it('keeps mismatched costs and future dates on the device', () => {
    const local = snapshot({
      vehicles: [localVehicle()],
      maintenance: [
        localMaintenance({ id: 'mismatch', cost: 20 }),
        localMaintenance({ id: 'future', performed_at: '2999-01-01' }),
        localMaintenance({ id: 'ok' }),
      ],
    })

    const plan = buildLinkPlan(local, account([]))

    expect(plan.maintenanceToCreate.map((entry) => entry.id)).toEqual(['ok'])
    expect(plan.skips.map((entry) => entry.reason).sort()).toEqual([
      'cost_mismatch',
      'invalid_maintenance',
    ])
  })
})

describe('vehicle archives', () => {
  it('archives new local vehicles and retries an archive this workspace created', () => {
    const local = snapshot({
      vehicles: [
        localVehicle({ id: 'v1', archived_at: now }),
        localVehicle({ id: 'v2', archived_at: now }),
        localVehicle({ id: 'v3', archived_at: now }),
      ],
      outbox: [outboxCreate('v1')],
    })
    const accountSnapshot = account([
      apiVehicle({ id: 'v1' }),
      apiVehicle({ id: 'v3' }),
    ])

    const plan = buildLinkPlan(local, accountSnapshot)

    expect(plan.archiveVehicleIds.sort()).toEqual(['v1', 'v2'])
    expect(plan.alreadyOnAccount.vehicles).toBe(2)
    expect(plan.willAdd.vehicles).toBe(1)
  })
})
