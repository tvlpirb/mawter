import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { Vehicle } from '../src/api/vehicles'
import { createFuelLogPdf, createServiceHistoryPdf } from '../src/reports/report-pdf'
import {
  buildFuelLogReport,
  buildServiceHistoryReport,
} from '../src/reports/vehicle-reports'

const vehicle: Vehicle = {
  id: 'veh-1',
  name: 'صحراوي',
  make: 'Toyota',
  model: 'Land Cruiser',
  year: 2018,
  license_plate: '12345',
  starting_odometer_km: 1000,
  notes: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const fillUp: FillUp = {
  id: 'fill-1',
  vehicle_id: vehicle.id,
  filled_at: '2026-01-10T10:00:00',
  odometer_km: 1400,
  volume_l: 30,
  price_per_liter: 2.5,
  is_partial: false,
  station: 'محطة الوقود',
  notes: 'Full tank',
  created_at: '2026-01-10T00:00:00Z',
  updated_at: '2026-01-10T00:00:00Z',
}

const maintenance: MaintenanceRecord = {
  id: 'maint-1',
  vehicle_id: vehicle.id,
  service_type: 'oil_change',
  service_types: ['oil_change', 'oil_filter'],
  performed_at: '2026-02-01',
  odometer_km: 2000,
  cost: 70,
  vendor: 'ورشة الخليج',
  notes: 'Used 5W-30',
  items: [
    { id: 'i1', name: 'Oil', cost: 50 },
    { id: 'i2', name: 'Oil filter', cost: 20 },
  ],
  created_at: '2026-02-01T00:00:00Z',
  updated_at: '2026-02-01T00:00:00Z',
}

const majorMaintenance: MaintenanceRecord = {
  ...maintenance,
  id: 'maint-2',
  service_type: 'tires',
  service_types: ['tires', 'inspection'],
  performed_at: '2026-05-01',
  odometer_km: 4500,
  cost: 300,
  vendor: 'Tire shop',
  notes: null,
  items: [{ id: 'i3', name: 'Tires', cost: 300 }],
  created_at: '2026-05-01T00:00:00Z',
  updated_at: '2026-05-01T00:00:00Z',
}

const options = {
  units: 'metric' as const,
  symbol: '﷼' as const,
  economyUnit: 'l_per_100km' as const,
}

function stubFontFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      const filename = url.endsWith('IBMPlexSansArabic-Bold.ttf')
        ? 'IBMPlexSansArabic-Bold.ttf'
        : 'IBMPlexSansArabic-Regular.ttf'
      const path = resolve(process.cwd(), 'public', 'fonts', filename)
      return new Response(readFileSync(path), { status: 200 })
    }),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('vehicle PDF reports', () => {
  it('creates a fuel log PDF with non-ASCII vehicle and station text', async () => {
    stubFontFetch()
    const report = buildFuelLogReport(vehicle, [fillUp], '2026-12-14T12:00:00Z')
    const { blob, filename } = await createFuelLogPdf(report, options)

    expect(filename).toBe('toyota-land-cruiser-fuel-log-2026-12-14.pdf')
    expect(blob.type).toBe('application/pdf')
    const bytes = new TextDecoder().decode(await blob.arrayBuffer())
    expect(bytes.startsWith('%PDF')).toBe(true)
    expect(blob.size).toBeGreaterThan(1000)
  })

  it('creates a service history PDF with item breakdowns and Arabic vendor text', async () => {
    stubFontFetch()
    const report = buildServiceHistoryReport(
      vehicle,
      [maintenance, majorMaintenance],
      '2026-12-14T12:00:00Z',
    )
    const { blob, filename } = await createServiceHistoryPdf(report, options)

    expect(filename).toBe(
      'toyota-land-cruiser-service-history-2026-12-14.pdf',
    )
    expect(blob.type).toBe('application/pdf')
    const bytes = new TextDecoder().decode(await blob.arrayBuffer())
    expect(bytes.startsWith('%PDF')).toBe(true)
    expect(blob.size).toBeGreaterThan(1000)
  })

  it('creates readable empty reports', async () => {
    stubFontFetch()
    const fuel = await createFuelLogPdf(
      buildFuelLogReport(vehicle, [], '2026-12-14T12:00:00Z'),
      options,
    )
    const service = await createServiceHistoryPdf(
      buildServiceHistoryReport(vehicle, [], '2026-12-14T12:00:00Z'),
      options,
    )

    for (const result of [fuel, service]) {
      expect(result.blob.type).toBe('application/pdf')
      const bytes = new TextDecoder().decode(await result.blob.arrayBuffer())
      expect(bytes.startsWith('%PDF')).toBe(true)
      expect(result.blob.size).toBeGreaterThan(1000)
    }
  })
})
