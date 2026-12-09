import type { MaintenanceRecord } from './api/maintenance'
import type { ScheduleRow, ScheduleStatus } from './maintenance-schedule'
import { recordServiceTypes } from './maintenance-types'

export type DiagramHotspot = {
  id: string
  serviceType: string
  label: string
  /** Position as a percentage of the drawing's width. */
  x: number
  /** Position as a percentage of the drawing's height. */
  y: number
  /** Position in the 3D scene: x front, y up, z right. */
  position: [number, number, number]
}

export type DiagramPoint = DiagramHotspot & {
  row: ScheduleRow | null
  status: ScheduleStatus
  count: number
  totalCost: number
  hasCost: boolean
}

/**
 * Service points for the prototype SUV map. Positions are percentages so the
 * numbered markers line up with the responsive drawing.
 */
export const DIAGRAM_HOTSPOTS: DiagramHotspot[] = [
  {
    id: 'engine-oil',
    serviceType: 'oil_change',
    label: 'Oil & filter',
    x: 84,
    y: 64,
    position: [1.35, 0.72, 0.55],
  },
  {
    id: 'air-filter',
    serviceType: 'air_filter',
    label: 'Air filter',
    x: 76.5,
    y: 54,
    position: [0.86, 1.2, 0.24],
  },
  {
    id: 'coolant',
    serviceType: 'coolant',
    label: 'Coolant',
    x: 90,
    y: 51,
    position: [1.68, 1.0, 0.34],
  },
  {
    id: 'battery',
    serviceType: 'battery',
    label: 'Battery',
    x: 71,
    y: 48,
    position: [0.48, 1.12, 0.57],
  },
  {
    id: 'tires',
    serviceType: 'tires',
    label: 'Tires',
    x: 76.9,
    y: 74,
    position: [1.45, 0.46, 1.06],
  },
  {
    id: 'brakes',
    serviceType: 'brakes',
    label: 'Brakes',
    x: 23.1,
    y: 74,
    position: [-1.45, 0.46, 1.06],
  },
  {
    id: 'transmission',
    serviceType: 'transmission',
    label: 'Transmission',
    x: 68,
    y: 66,
    position: [0.25, 0.42, 0.28],
  },
  {
    id: 'differential',
    serviceType: 'differential',
    label: 'Differential',
    x: 28.1,
    y: 69,
    position: [-1.45, 0.42, 0],
  },
  {
    id: 'suspension',
    serviceType: 'suspension',
    label: 'Suspension',
    x: 48.8,
    y: 74,
    position: [1.15, 0.4, 0.8],
  },
  {
    id: 'fuel-filter',
    serviceType: 'fuel_filter',
    label: 'Fuel filter',
    x: 43.8,
    y: 66,
    position: [-0.38, 0.52, 0.82],
  },
]

/** Join the static map points to a vehicle's derived schedule and spend. */
export function buildDiagramPoints(
  hotspots: DiagramHotspot[],
  rows: ScheduleRow[],
  records: MaintenanceRecord[],
): DiagramPoint[] {
  return hotspots.map((hotspot) => {
    const row =
      rows.find((entry) => entry.serviceType === hotspot.serviceType) ?? null
    const matching = records.filter((record) =>
      recordServiceTypes(record).includes(hotspot.serviceType),
    )
    const costs = matching
      .map((record) => record.cost)
      .filter((cost): cost is number => cost !== null)
    return {
      ...hotspot,
      row,
      status: row?.status ?? 'untracked',
      count: matching.length,
      totalCost: costs.reduce((sum, cost) => sum + cost, 0),
      hasCost: costs.length > 0,
    }
  })
}

/** The point worth showing first: overdue, then due soon, then the first. */
export function defaultDiagramPoint(
  points: DiagramPoint[],
): DiagramPoint | null {
  return (
    points.find((point) => point.status === 'overdue') ??
    points.find((point) => point.status === 'due_soon') ??
    points[0] ??
    null
  )
}
