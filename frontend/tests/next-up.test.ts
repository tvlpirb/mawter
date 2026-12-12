import { describe, expect, it } from 'vitest'

import type { MaintenanceReminder } from '../src/api/reminders'
import type { Vehicle } from '../src/api/vehicles'
import { buildNextUpRows, selectNextUpRows } from '../src/next-up'
import { buildReminderRows } from '../src/reminder-view'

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

const TODAY = '2026-02-01'

function reminder(overrides: Partial<MaintenanceReminder>): MaintenanceReminder {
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

function rowsFrom(reminders: MaintenanceReminder[]) {
  return buildReminderRows(
    [{ vehicle, reminders, maintenance: [], fillUps: [] }],
    TODAY,
  )
}

describe('Home next-up horizon', () => {
  it('keeps overdue work and date-based work up to 60 days out', () => {
    const rows = rowsFrom([
      reminder({
        id: 'overdue',
        service_type: 'brakes',
        baseline_at: '2025-12-01',
      }),
      reminder({
        id: 'sixty',
        service_type: 'tires',
        interval_days: 305,
        baseline_at: '2025-06-01',
      }),
      reminder({
        id: 'sixty-one',
        service_type: 'battery',
        interval_days: 306,
        baseline_at: '2025-06-01',
      }),
      reminder({
        id: 'far',
        service_type: 'air_filter',
        interval_days: 180,
        baseline_at: '2026-01-01',
      }),
    ])

    expect(rows.find((entry) => entry.row.serviceType === 'tires')?.row.due?.daysRemaining).toBe(60)
    expect(rows.find((entry) => entry.row.serviceType === 'battery')?.row.due?.daysRemaining).toBe(61)
    expect(
      selectNextUpRows(rows).map((entry) => entry.row.serviceType),
    ).toEqual(['brakes', 'tires'])
    expect(buildNextUpRows(rows)).toHaveLength(2)
  })

  it('drops reminders that have never started', () => {
    const rows = rowsFrom([
      reminder({
        id: 'unstarted',
        service_type: 'coolant',
        interval_days: null,
        interval_km: null,
      }),
    ])

    expect(
      rows.find((entry) => entry.row.serviceType === 'coolant')?.row.status,
    ).toBe('not_started')
    expect(selectNextUpRows(rows)).toEqual([])
  })
})
