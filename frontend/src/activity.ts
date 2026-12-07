import type { FillUp } from './api/fill-ups'
import type { Vehicle } from './api/vehicles'
import { formatMonthYear } from './dates'
import { buildFillUpLog, type FillUpLogEntry } from './fillup-log'

export type ActivityEntry = {
  vehicle: Vehicle
  entry: FillUpLogEntry
}

export type ActivityMonth = {
  key: string
  label: string
  entries: ActivityEntry[]
}

/** A cross-vehicle feed of fill-ups, grouped by month, newest first. */
export function buildActivity(
  fleet: { vehicle: Vehicle; fillUps: FillUp[] }[],
): ActivityMonth[] {
  const byMonth = new Map<string, ActivityEntry[]>()
  for (const { vehicle, fillUps } of fleet) {
    for (const month of buildFillUpLog(fillUps)) {
      const list = byMonth.get(month.key) ?? []
      for (const entry of month.entries) {
        list.push({ vehicle, entry })
      }
      byMonth.set(month.key, list)
    }
  }

  return Array.from(byMonth)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, list]) => ({
      key,
      label: formatMonthYear(`${key}-01`),
      entries: [...list].sort((a, b) =>
        a.entry.fillUp.filled_at < b.entry.fillUp.filled_at ? 1 : -1,
      ),
    }))
}
