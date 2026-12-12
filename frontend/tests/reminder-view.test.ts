import { describe, expect, it } from 'vitest'

import type { MaintenanceReminder } from '../src/api/reminders'
import type { Vehicle } from '../src/api/vehicles'
import {
  buildReminderRows,
  countReminders,
  groupReminderRows,
  nextReminderRow,
  reminderDateCountdown,
  reminderDistanceCountdown,
  reminderSourceText,
  reminderSummaryText,
} from '../src/reminder-view'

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

describe('reminder view helpers', () => {
  it('builds and groups fleet reminder rows with counts', () => {
    const rows = buildReminderRows(
      [
        {
          vehicle,
          reminders: [
            reminder(),
            reminder({
              id: 'r2',
              service_type: 'tires',
              interval_days: 365,
              baseline_at: '2026-12-01',
            }),
          ],
          maintenance: [],
          fillUps: [],
        },
      ],
      '2026-02-01',
    )

    expect(rows).toHaveLength(2)
    expect(countReminders(rows)).toMatchObject({
      overdue: 1,
      upcoming: 1,
      total: 2,
    })
    expect(groupReminderRows(rows).map((group) => group.status)).toEqual([
      'overdue',
      'upcoming',
    ])
    expect(reminderSummaryText(countReminders(rows))).toBe('1 overdue')
  })

  it('picks the most urgent fleet reminder, not the first input row', () => {
    const rows = buildReminderRows(
      [
        {
          vehicle: { ...vehicle, id: 'v-slow', name: 'Slow' },
          reminders: [
            reminder({
              id: 'r-slow',
              vehicle_id: 'v-slow',
              interval_days: 365,
              baseline_at: '2026-01-01',
            }),
          ],
          maintenance: [],
          fillUps: [],
        },
        {
          vehicle: { ...vehicle, id: 'v-urgent', name: 'Urgent' },
          reminders: [
            reminder({
              id: 'r-urgent',
              vehicle_id: 'v-urgent',
              interval_days: 30,
              baseline_at: '2025-12-01',
            }),
          ],
          maintenance: [],
          fillUps: [],
        },
      ],
      '2026-02-01',
    )

    expect(nextReminderRow(rows)?.vehicle.name).toBe('Urgent')
  })

  it('formats countdowns and source', () => {
    expect(reminderDateCountdown(0)).toBe('Due today')
    expect(reminderDateCountdown(-3)).toBe('3 days overdue')
    expect(reminderDateCountdown(12)).toBe('in 12 days')
    expect(reminderDistanceCountdown(540, (km) => `${km} km`)).toBe('in 540 km')
    expect(reminderDistanceCountdown(-540, (km) => `${km} km`)).toBe(
      '540 km overdue',
    )

    const rows = buildReminderRows(
      [
        {
          vehicle,
          reminders: [reminder()],
          maintenance: [],
          fillUps: [],
        },
      ],
      '2026-02-01',
    )
    expect(reminderSourceText(rows[0]!.row, (value) => value)).toBe(
      'From baseline on 2026-01-01',
    )
  })
})
