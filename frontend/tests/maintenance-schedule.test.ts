import { describe, expect, it } from 'vitest'

import type { MaintenanceRecord } from '../src/api/maintenance'
import type { MaintenanceReminder } from '../src/api/reminders'
import type { Vehicle } from '../src/api/vehicles'
import {
  buildMaintenanceSchedule,
  nextServiceText,
  urgentScheduleRows,
} from '../src/maintenance-schedule'

const vehicle: Vehicle = {
  id: 'v1',
  name: 'Daily',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: null,
  starting_odometer_km: 1000,
  notes: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function record(overrides: Partial<MaintenanceRecord> = {}): MaintenanceRecord {
  return {
    id: 'm1',
    vehicle_id: 'v1',
    service_type: 'oil_change',
    performed_at: '2026-06-01',
    odometer_km: 5000,
    cost: 100,
    vendor: null,
    notes: 'Synthetic',
    items: [],
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...overrides,
  }
}

function reminder(overrides: Partial<MaintenanceReminder> = {}): MaintenanceReminder {
  return {
    id: 'r1',
    vehicle_id: 'v1',
    service_type: 'oil_change',
    interval_days: 30,
    interval_km: null,
    due_on: null,
    baseline_at: '2026-01-01',
    baseline_odometer_km: 1000,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('buildMaintenanceSchedule', () => {
  it('merges last service and next due per type', () => {
    const rows = buildMaintenanceSchedule(
      [record()],
      [reminder()],
      [],
      vehicle,
      '2026-06-20',
    )

    expect(rows).toHaveLength(1)
    expect(rows[0]?.serviceType).toBe('oil_change')
    expect(rows[0]?.lastRecord?.odometer_km).toBe(5000)
    expect(rows[0]?.due?.dueDate).toBe('2026-07-01')
    expect(rows[0]?.status).toBe('due_soon')
  })

  it('shows a multi-service record for each included service', () => {
    const rows = buildMaintenanceSchedule(
      [record({ service_types: ['oil_change', 'oil_filter'] })],
      [reminder({ service_type: 'oil_filter', interval_days: 30 })],
      [],
      vehicle,
      '2026-06-10',
    )

    expect(rows.map((row) => row.serviceType).sort()).toEqual([
      'oil_change',
      'oil_filter',
    ])
    const filter = rows.find((row) => row.serviceType === 'oil_filter')
    expect(filter?.lastRecord?.id).toBe('m1')
    expect(filter?.due?.fromService).toBe(true)
  })

  it('marks services without a reminder as untracked', () => {
    const rows = buildMaintenanceSchedule(
      [record({ service_type: 'tires' })],
      [],
      [],
      vehicle,
      '2026-06-15',
    )

    expect(rows[0]?.status).toBe('untracked')
    expect(rows[0]?.lastRecord?.service_type).toBe('tires')
  })

  it('sorts overdue first', () => {
    const rows = buildMaintenanceSchedule(
      [
        record({ service_type: 'tires' }),
        record({ service_type: 'oil_change' }),
      ],
      [
        reminder({ service_type: 'oil_change' }),
        reminder({
          id: 'r2',
          service_type: 'brakes',
          interval_days: 10,
          baseline_at: '2026-01-01',
        }),
      ],
      [],
      vehicle,
      '2026-06-15',
    )

    expect(rows[0]?.serviceType).toBe('brakes')
    expect(rows[0]?.status).toBe('overdue')
  })
})

describe('schedule helpers', () => {
  it('filters to urgent rows', () => {
    const rows = buildMaintenanceSchedule(
      [record({ service_type: 'tires' })],
      [reminder()],
      [],
      vehicle,
      '2026-06-15',
    )
    expect(urgentScheduleRows(rows).map((row) => row.serviceType)).toEqual([
      'oil_change',
    ])
  })

  it('describes the next service', () => {
    const rows = buildMaintenanceSchedule([record()], [reminder()], [], vehicle, '2026-06-15')
    expect(
      nextServiceText(rows[0]!, (date) => date, (km) => `${km} km`),
    ).toBe('2026-07-01')
    expect(nextServiceText({ ...rows[0]!, due: null }, String, String)).toBe(
      'No reminder',
    )
  })
})
