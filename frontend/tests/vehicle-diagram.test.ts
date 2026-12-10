import { describe, expect, it } from 'vitest'

import type { MaintenanceRecord } from '../src/api/maintenance'
import type { ScheduleRow } from '../src/maintenance-schedule'
import {
  buildDiagramPoints,
  defaultDiagramPoint,
  diagramTone,
  type DiagramHotspot,
} from '../src/vehicle-diagram'

const record: MaintenanceRecord = {
  id: 'm1',
  vehicle_id: 'v1',
  service_type: 'oil_change',
  service_types: ['oil_change', 'oil_filter'],
  performed_at: '2026-11-01',
  odometer_km: 14000,
  cost: 120,
  vendor: null,
  notes: null,
  items: [],
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
}

const hotspots: DiagramHotspot[] = [
  { id: 'oil', serviceType: 'oil_change', label: 'Oil', x: 80, y: 60, position: [1.3, 0.9, 0.5] },
  { id: 'filter', serviceType: 'oil_filter', label: 'Filter', x: 70, y: 50, position: [1.0, 1.1, 0.4] },
  { id: 'brakes', serviceType: 'brakes', label: 'Brakes', x: 20, y: 70, position: [-1.4, 0.4, 1.0] },
]

function row(overrides: Partial<ScheduleRow> = {}): ScheduleRow {
  return {
    serviceType: 'oil_change',
    lastRecord: record,
    reminder: null,
    due: null,
    status: 'untracked',
    ...overrides,
  }
}

describe('buildDiagramPoints', () => {
  it('joins rows, counts and spend by service type', () => {
    const points = buildDiagramPoints(hotspots, [row()], [record])

    const oil = points.find((point) => point.id === 'oil')
    expect(oil).toMatchObject({
      count: 1,
      totalCost: 120,
      hasCost: true,
      status: 'untracked',
      tone: 'neutral',
    })
    expect(oil?.row?.serviceType).toBe('oil_change')

    const filter = points.find((point) => point.id === 'filter')
    expect(filter?.count).toBe(1)
    expect(filter?.totalCost).toBe(120)
  })

  it('leaves services without a row or record untracked', () => {
    const [brakes] = buildDiagramPoints([hotspots[2]!], [], [])
    expect(brakes).toMatchObject({
      status: 'untracked',
      count: 0,
      totalCost: 0,
      hasCost: false,
      row: null,
    })
  })

  it('maps each schedule state and 75% progress to a map tone', () => {
    expect(diagramTone('overdue', 1)).toBe('overdue')
    expect(diagramTone('due_soon', 0.9)).toBe('soon')
    expect(diagramTone('upcoming', 0.75)).toBe('soon')
    expect(diagramTone('upcoming', 0.74)).toBe('good')
    expect(diagramTone('completed', 1)).toBe('good')
    expect(diagramTone('not_started', null)).toBe('neutral')
    expect(diagramTone('untracked', null)).toBe('neutral')
  })

  it('stores the tone on built points', () => {
    const points = buildDiagramPoints(
      [hotspots[0]!],
      [row({ status: 'overdue' })],
      [],
    )
    expect(points[0]?.tone).toBe('overdue')
  })

  it('defaults to the most urgent point, then the first', () => {
    const points = buildDiagramPoints(
      hotspots,
      [
        row({ status: 'upcoming' }),
        row({ serviceType: 'brakes', status: 'overdue' }),
      ],
      [record],
    )

    expect(defaultDiagramPoint(points)?.id).toBe('brakes')
    expect(
      defaultDiagramPoint(points.filter((point) => point.id !== 'brakes'))
        ?.id,
    ).toBe('oil')
  })
})
