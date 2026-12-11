import { describe, expect, it } from 'vitest'

import {
  conflictVehicleId,
  conflictVehicleName,
  groupConflicts,
} from '../src/data/conflict-groups'
import type { SyncConflict } from '../src/local/types'

const NOW = '2026-12-10T09:00:00Z'
const VEHICLE_A = '11111111-1111-1111-1111-111111111111'
const VEHICLE_B = '22222222-2222-2222-2222-222222222222'

function conflict(overrides: Partial<SyncConflict> = {}): SyncConflict {
  return {
    id: 'conflict-1',
    entity: 'fill_up',
    entity_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    vehicle_id: VEHICLE_A,
    action: 'create',
    base_revision: null,
    server_revision: 2,
    server_deleted: false,
    incoming_deleted: false,
    server_payload: null,
    incoming_payload: null,
    status: 'open',
    resolution: null,
    resolved_at: null,
    created_at: NOW,
    ...overrides,
  }
}

const names = new Map([
  [VEHICLE_A, 'Daily driver'],
  [VEHICLE_B, 'Weekend car'],
])

function lookup(vehicleId: string | null): string | null {
  return vehicleId ? (names.get(vehicleId) ?? null) : null
}

describe('groupConflicts', () => {
  it('groups by vehicle then by entity and action, preserving newest-first order', () => {
    const newest = conflict({ id: 'conflict-1', action: 'create', entity: 'fill_up' })
    const older = conflict({
      id: 'conflict-2',
      entity_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      action: 'create',
      entity: 'fill_up',
    })
    const vehicleEdit = conflict({
      id: 'conflict-3',
      entity: 'vehicle',
      entity_id: VEHICLE_A,
      action: 'update',
    })
    const otherVehicle = conflict({
      id: 'conflict-4',
      entity: 'reminder',
      entity_id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      vehicle_id: VEHICLE_B,
      action: 'update',
    })

    const groups = groupConflicts(
      [newest, older, vehicleEdit, otherVehicle],
      lookup,
    )

    expect(groups.map((group) => group.vehicleName)).toEqual([
      'Daily driver',
      'Weekend car',
    ])
    expect(groups[0].conflicts.map((entry) => entry.id)).toEqual([
      'conflict-1',
      'conflict-2',
      'conflict-3',
    ])
    expect(groups[0].categories.map((category) => category.label)).toEqual([
      'Add Fill-up',
      'Edit Vehicle',
    ])
    expect(groups[1].categories).toEqual([
      {
        key: 'update:reminder',
        label: 'Edit Reminder',
        conflicts: [otherVehicle],
      },
    ])
  })

  it('falls back to the vehicle snapshot name when the local row is gone', () => {
    const vehicleConflict = conflict({
      entity: 'vehicle',
      entity_id: VEHICLE_A,
      vehicle_id: VEHICLE_A,
      server_payload: { name: 'Recovered car' },
      incoming_payload: { name: 'Device name' },
    })

    const groups = groupConflicts([vehicleConflict], () => null)

    expect(groups).toHaveLength(1)
    expect(groups[0].vehicleName).toBe('Recovered car')
  })

  it('keeps conflicts without a vehicle in an Unknown vehicle group', () => {
    const orphan = conflict({ vehicle_id: null, entity: 'fill_up' })

    const groups = groupConflicts([orphan], lookup)

    expect(groups).toHaveLength(1)
    expect(groups[0].key).toBe('unknown')
    expect(groups[0].vehicleName).toBe('Unknown vehicle')
    expect(conflictVehicleId(orphan)).toBeNull()
  })

  it('names a vehicle conflict after its id when no payload name exists', () => {
    const vehicleConflict = conflict({
      entity: 'vehicle',
      entity_id: VEHICLE_A,
      vehicle_id: null,
      server_payload: {},
      incoming_payload: {},
    })

    expect(conflictVehicleName([vehicleConflict], VEHICLE_A, lookup)).toBe(
      'Daily driver',
    )
  })
})
