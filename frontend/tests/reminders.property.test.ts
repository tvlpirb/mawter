import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import type { FillUp } from '../src/api/fill-ups'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { MaintenanceReminder } from '../src/api/reminders'
import type { Vehicle } from '../src/api/vehicles'
import { buildMaintenanceSchedule } from '../src/maintenance-schedule'
import {
  currentOdometerKm,
  describeReminder,
  mostUrgent,
  worstStatus,
  type ReminderStatus,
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

const SEVERITY: Record<ReminderStatus, number> = {
  overdue: 3,
  due_soon: 2,
  upcoming: 1,
  not_started: 0,
  completed: -1,
}

function isoDay(offset: number): string {
  return new Date(Date.UTC(2025, 11, 1) + offset * 86_400_000)
    .toISOString()
    .slice(0, 10)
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
    cost: null,
    vendor: null,
    notes: null,
    items: [],
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...overrides,
  }
}

const day = fc.integer({ min: 0, max: 700 }).map(isoDay)

describe('reminder properties', () => {
  it('keeps progress within 0 and 1', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),
        day,
        (intervalDays, today) => {
          const due = describeReminder(
            reminder({ interval_days: intervalDays }),
            [],
            [],
            vehicle,
            today,
          )
          expect(due.progress).not.toBeNull()
          expect(due.progress!).toBeGreaterThanOrEqual(0)
          expect(due.progress!).toBeLessThanOrEqual(1)
        },
      ),
    )
  })

  it('never improves status as time passes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),
        day,
        day,
        (intervalDays, a, b) => {
          const [earlier, later] = a <= b ? [a, b] : [b, a]
          const subject = reminder({ interval_days: intervalDays })
          const first = describeReminder(subject, [], [], vehicle, earlier)
          const second = describeReminder(subject, [], [], vehicle, later)
          expect(SEVERITY[second.status]).toBeGreaterThanOrEqual(
            SEVERITY[first.status],
          )
        },
      ),
    )
  })

  it('completes a dated reminder once a matching service is logged', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 0, max: 300 }),
        (createdOffset, performedOffset) => {
          const created = isoDay(createdOffset)
          const performed = isoDay(createdOffset + performedOffset)
          const subject = reminder({
            interval_days: null,
            due_on: isoDay(400),
            created_at: `${created}T00:00:00Z`,
          })
          const due = describeReminder(
            subject,
            [record({ performed_at: performed })],
            [],
            vehicle,
            isoDay(100),
          )
          expect(due.status).toBe('completed')
        },
      ),
    )
  })

  it('aggregates to the worst status', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 500 }), { maxLength: 4 }),
        day,
        (intervals, today) => {
          const dues = intervals.map((interval, index) =>
            describeReminder(
              reminder({ id: `r${index}`, interval_days: interval }),
              [],
              [],
              vehicle,
              today,
            ),
          )
          const expected = Math.max(...dues.map((due) => SEVERITY[due.status]))
          const aggregate = worstStatus(dues)
          if (expected >= SEVERITY.due_soon) {
            expect(aggregate).not.toBeNull()
            expect(SEVERITY[aggregate!]).toBe(expected)
          } else {
            expect(aggregate).toBeNull()
          }
          if (expected >= SEVERITY.due_soon) {
            expect(mostUrgent(dues)).not.toBeNull()
          } else {
            expect(mostUrgent(dues)).toBeNull()
          }
        },
      ),
    )
  })

  it('reports an odometer at least as high as every reading', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 500_000 }), { maxLength: 8 }),
        (readings) => {
          const fillUps: FillUp[] = readings.map((odometer_km, index) => ({
            id: `f${index}`,
            vehicle_id: 'v1',
            filled_at: '2026-02-01T10:00:00',
            odometer_km,
            volume_l: 40,
            price_per_liter: 1.5,
            is_partial: false,
            station: null,
            notes: null,
            created_at: '2026-02-01T00:00:00Z',
            updated_at: '2026-02-01T00:00:00Z',
          }))
          const current = currentOdometerKm(vehicle, fillUps, [])
          expect(current).not.toBeNull()
          expect(current!).toBeGreaterThanOrEqual(1000)
          for (const reading of readings) {
            expect(current!).toBeGreaterThanOrEqual(reading)
          }
        },
      ),
    )
  })

  it('schedules the union of recorded and reminded service types', () => {
    const serviceType = fc.constantFrom('a', 'b', 'c')
    fc.assert(
      fc.property(
        fc.array(serviceType, { maxLength: 6 }),
        fc.array(serviceType, { maxLength: 6 }),
        (recordTypes, reminderTypes) => {
          const records = recordTypes.map((type, index) =>
            record({ id: `m${index}`, service_type: type }),
          )
          const reminders = reminderTypes.map((type, index) =>
            reminder({ id: `r${index}`, service_type: type }),
          )
          const rows = buildMaintenanceSchedule(
            records,
            reminders,
            [],
            vehicle,
            '2026-06-01',
          )
          const expected = new Set([...recordTypes, ...reminderTypes])
          expect(new Set(rows.map((row) => row.serviceType))).toEqual(expected)
        },
      ),
    )
  })
})
