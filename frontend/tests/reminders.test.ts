import { describe, expect, it } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { MaintenanceReminder } from '../src/api/reminders'
import type { Vehicle } from '../src/api/vehicles'
import {
  currentOdometerKm,
  describeReminder,
  mostUrgent,
  worstStatus,
} from '../src/reminders'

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

function reminder(overrides: Partial<MaintenanceReminder> = {}): MaintenanceReminder {
  return {
    id: 'r1',
    vehicle_id: 'v1',
    service_type: 'oil_change',
    interval_days: 180,
    interval_km: null,
    due_on: null,
    baseline_at: '2026-01-01',
    baseline_odometer_km: 1000,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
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
    notes: null,
    items: [],
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...overrides,
  }
}

function fillUp(odometerKm: number): FillUp {
  return {
    id: `f${odometerKm}`,
    vehicle_id: 'v1',
    filled_at: '2026-06-02T10:00:00',
    odometer_km: odometerKm,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: '2026-06-02T00:00:00Z',
    updated_at: '2026-06-02T00:00:00Z',
  }
}

describe('currentOdometerKm', () => {
  it('takes the greatest known reading', () => {
    expect(
      currentOdometerKm(vehicle, [fillUp(4000)], [record({ odometer_km: 5000 })]),
    ).toBe(5000)
  })
})

describe('describeReminder', () => {
  it('matches a record that includes the service as a secondary type', () => {
    const due = describeReminder(
      reminder({ service_type: 'oil_filter', interval_days: 180 }),
      [record({ service_types: ['oil_change', 'oil_filter'] })],
      [fillUp(5000)],
      vehicle,
      '2026-09-01',
    )

    expect(due.fromService).toBe(true)
    expect(due.dueDate).toBe('2026-11-28')
    expect(due.status).toBe('upcoming')
  })

  it('uses the latest service record over the baseline', () => {
    const due = describeReminder(
      reminder(),
      [record({ performed_at: '2026-05-01', odometer_km: 4000 }), record()],
      [fillUp(5000)],
      vehicle,
      '2026-09-01',
    )

    expect(due.fromService).toBe(true)
    expect(due.dueDate).toBe('2026-11-28')
    expect(due.daysRemaining).toBe(88)
    expect(due.status).toBe('upcoming')
  })

  it('falls back to the baseline when no service exists', () => {
    const due = describeReminder(reminder(), [], [], vehicle, '2026-06-01')

    expect(due.fromService).toBe(false)
    expect(due.dueDate).toBe('2026-06-30')
    expect(due.daysRemaining).toBe(29)
  })

  it('marks a date within two weeks as due soon', () => {
    const due = describeReminder(reminder(), [], [], vehicle, '2026-06-17')
    expect(due.daysRemaining).toBe(13)
    expect(due.status).toBe('due_soon')
    expect(due.progress).toBeCloseTo((180 - 13) / 180)
  })

  it('marks a past date as overdue', () => {
    const due = describeReminder(reminder(), [], [], vehicle, '2026-07-02')
    expect(due.status).toBe('overdue')
  })

  it('handles distance intervals with the current odometer', () => {
    const due = describeReminder(
      reminder({ interval_days: null, interval_km: 10000 }),
      [],
      [fillUp(10800)],
      vehicle,
      '2026-06-01',
    )

    expect(due.dueOdometerKm).toBe(11000)
    expect(due.kmRemaining).toBe(200)
    expect(due.status).toBe('due_soon')
    expect(due.progress).toBeCloseTo(0.98)
  })

  it('marks a passed distance as overdue', () => {
    const due = describeReminder(
      reminder({ interval_days: null, interval_km: 10000 }),
      [],
      [fillUp(11500)],
      vehicle,
      '2026-06-01',
    )
    expect(due.status).toBe('overdue')
  })

  it('is not started without a base odometer', () => {
    const due = describeReminder(
      reminder({ interval_days: null, interval_km: 10000, baseline_odometer_km: null }),
      [],
      [],
      { ...vehicle, starting_odometer_km: null },
      '2026-06-01',
    )
    expect(due.status).toBe('not_started')
  })
})

describe('specific due dates', () => {
  const dated = reminder({
    interval_days: null,
    interval_km: null,
    due_on: '2026-07-01',
    created_at: '2026-01-01T00:00:00Z',
  })

  it('uses the due date directly', () => {
    const due = describeReminder(dated, [], [], vehicle, '2026-06-20')
    expect(due.dueDate).toBe('2026-07-01')
    expect(due.daysRemaining).toBe(11)
    expect(due.status).toBe('due_soon')
  })

  it('is overdue once the date passes', () => {
    const due = describeReminder(dated, [], [], vehicle, '2026-07-02')
    expect(due.status).toBe('overdue')
  })

  it('completes when a matching service is logged after creation', () => {
    const due = describeReminder(
      dated,
      [record({ performed_at: '2026-02-01' })],
      [],
      vehicle,
      '2026-06-20',
    )
    expect(due.status).toBe('completed')
    expect(due.progress).toBe(1)
  })

  it('ignores completed reminders when aggregating', () => {
    const completed = describeReminder(dated, [record({ performed_at: '2026-02-01' })], [], vehicle, '2026-06-20')
    expect(worstStatus([completed])).toBeNull()
    expect(mostUrgent([completed])).toBeNull()
  })
})

describe('status aggregation', () => {
  const soon = describeReminder(reminder(), [], [], vehicle, '2026-06-20')
  const overdue = describeReminder(reminder(), [], [], vehicle, '2026-07-10')

  it('finds the worst status', () => {
    expect(worstStatus([soon, overdue])).toBe('overdue')
    expect(worstStatus([soon])).toBe('due_soon')
  })

  it('ignores healthy reminders', () => {
    const upcoming = describeReminder(reminder(), [], [], vehicle, '2026-02-01')
    expect(worstStatus([upcoming])).toBeNull()
  })

  it('picks the overdue reminder as most urgent', () => {
    expect(mostUrgent([soon, overdue])?.reminder.id).toBe('r1')
    expect(mostUrgent([soon])?.status).toBe('due_soon')
  })
})
