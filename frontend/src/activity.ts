import type { FillUp } from './api/fill-ups'
import type { MaintenanceRecord } from './api/maintenance'
import type { Vehicle } from './api/vehicles'
import { formatMonthYear } from './dates'
import { buildFillUpLog, type FillUpLogEntry } from './fillup-log'

export type ActivityItem =
  | {
      kind: 'fill-up'
      vehicle: Vehicle
      fillUp: FillUp
      entry: FillUpLogEntry
    }
  | {
      kind: 'maintenance'
      vehicle: Vehicle
      record: MaintenanceRecord
    }

export type ActivityMonth = {
  key: string
  label: string
  items: ActivityItem[]
}

function itemDate(item: ActivityItem): string {
  return item.kind === 'fill-up'
    ? item.fillUp.filled_at
    : item.record.performed_at
}

/** A cross-vehicle feed of fill-ups and maintenance, newest first by month. */
export function buildActivity(
  fleet: {
    vehicle: Vehicle
    fillUps: FillUp[]
    maintenance: MaintenanceRecord[]
  }[],
): ActivityMonth[] {
  const byMonth = new Map<string, ActivityItem[]>()
  const add = (date: string, item: ActivityItem) => {
    const key = date.slice(0, 7)
    const list = byMonth.get(key) ?? []
    list.push(item)
    byMonth.set(key, list)
  }

  for (const { vehicle, fillUps, maintenance } of fleet) {
    for (const month of buildFillUpLog(fillUps)) {
      for (const entry of month.entries) {
        add(entry.fillUp.filled_at, {
          kind: 'fill-up',
          vehicle,
          fillUp: entry.fillUp,
          entry,
        })
      }
    }
    for (const record of maintenance) {
      add(record.performed_at, { kind: 'maintenance', vehicle, record })
    }
  }

  return Array.from(byMonth)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, items]) => ({
      key,
      label: formatMonthYear(`${key}-01`),
      items: [...items].sort((a, b) => (itemDate(a) < itemDate(b) ? 1 : -1)),
    }))
}
