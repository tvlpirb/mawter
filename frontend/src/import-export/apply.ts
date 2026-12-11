import { errorMessage } from '../api/client'
import type { FillUpInput } from '../api/fill-ups'
import type { Vehicle } from '../api/vehicles'
import {
  archiveVehicle,
  createFillUp,
  createVehicle,
  listFillUps,
  listVehicles,
  restoreVehicle,
  updateFillUp,
  updateVehicle,
} from '../data/repository'
import { queryClient } from '../query-client'
import type { ParsedFillUp, ParsedVehicle } from './csv'

export type ImportPreview = {
  vehiclesAdded: number
  vehiclesUpdated: number
  fillUpsAdded: number
  fillUpsUpdated: number
}

export type ImportSummary = ImportPreview & {
  errors: number
  failed: string[]
  /** Vehicle and fill-up ids touched by this import, for conflict review. */
  entityIds: string[]
}

type CurrentData = {
  vehicles: Map<string, Vehicle>
  fillUpIds: Map<string, Set<string>>
}

async function currentData(): Promise<CurrentData> {
  const vehicles = await listVehicles('all')
  const vehicleMap = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]))
  const fillUpIds = new Map<string, Set<string>>()
  await Promise.all(
    vehicles.map(async (vehicle) => {
      const fillUps = await listFillUps(vehicle.id)
      fillUpIds.set(vehicle.id, new Set(fillUps.map((fillUp) => fillUp.id)))
    }),
  )
  return { vehicles: vehicleMap, fillUpIds }
}

function orderedFillUps(fillUps: ParsedFillUp[]): ParsedFillUp[] {
  return [...fillUps].sort((a, b) =>
    a.filledAt === b.filledAt
      ? a.odometerKm - b.odometerKm
      : a.filledAt < b.filledAt
        ? -1
        : 1,
  )
}

export async function computeImportPreview(
  parsed: ParsedVehicle[],
): Promise<ImportPreview> {
  const data = await currentData()
  const summary: ImportPreview = {
    vehiclesAdded: 0,
    vehiclesUpdated: 0,
    fillUpsAdded: 0,
    fillUpsUpdated: 0,
  }
  for (const vehicle of parsed) {
    if (data.vehicles.has(vehicle.guid)) {
      summary.vehiclesUpdated += 1
    } else {
      summary.vehiclesAdded += 1
    }
    const ids = data.fillUpIds.get(vehicle.guid) ?? new Set<string>()
    for (const fillUp of vehicle.fillUps) {
      if (ids.has(fillUp.guid)) {
        summary.fillUpsUpdated += 1
      } else {
        summary.fillUpsAdded += 1
      }
    }
  }
  return summary
}

export async function applyImport(parsed: ParsedVehicle[]): Promise<ImportSummary> {
  const data = await currentData()
  const summary: ImportSummary = {
    vehiclesAdded: 0,
    vehiclesUpdated: 0,
    fillUpsAdded: 0,
    fillUpsUpdated: 0,
    errors: 0,
    failed: [],
    entityIds: [],
  }

  for (const vehicle of parsed) {
    const existing = data.vehicles.get(vehicle.guid)
    try {
      if (existing) {
        await updateVehicle(vehicle.guid, {
          name: vehicle.name,
          make: vehicle.make,
          model: vehicle.model,
          year: vehicle.year,
          license_plate: vehicle.plate,
          notes: vehicle.notes,
        })
        if (vehicle.active && existing.archived_at) {
          await restoreVehicle(vehicle.guid)
        } else if (!vehicle.active && !existing.archived_at) {
          await archiveVehicle(vehicle.guid)
        }
        summary.vehiclesUpdated += 1
      } else {
        await createVehicle({
          id: vehicle.guid,
          name: vehicle.name,
          make: vehicle.make,
          model: vehicle.model,
          year: vehicle.year,
          license_plate: vehicle.plate,
          starting_odometer_km: null,
          notes: vehicle.notes,
        })
        if (!vehicle.active) {
          await archiveVehicle(vehicle.guid)
        }
        summary.vehiclesAdded += 1
      }
      summary.entityIds.push(vehicle.guid)
    } catch (error) {
      summary.errors += 1
      summary.failed.push(`Vehicle ${vehicle.name || vehicle.guid}: ${errorMessage(error)}`)
      continue
    }

    const ids = data.fillUpIds.get(vehicle.guid) ?? new Set<string>()
    for (const fillUp of orderedFillUps(vehicle.fillUps)) {
      if (fillUp.pricePerLiter === null) {
        summary.errors += 1
        summary.failed.push(`Fill-up ${fillUp.filledAt}: missing price.`)
        continue
      }
      const payload: FillUpInput = {
        filled_at: fillUp.filledAt,
        odometer_km: fillUp.odometerKm,
        volume_l: fillUp.volumeL,
        price_per_liter: fillUp.pricePerLiter,
        is_partial: fillUp.isPartial,
        station: fillUp.station,
        notes: fillUp.notes,
      }
      try {
        if (ids.has(fillUp.guid)) {
          await updateFillUp(vehicle.guid, fillUp.guid, payload)
          summary.fillUpsUpdated += 1
        } else {
          await createFillUp(vehicle.guid, { id: fillUp.guid, ...payload })
          summary.fillUpsAdded += 1
        }
        summary.entityIds.push(fillUp.guid)
      } catch (error) {
        summary.errors += 1
        summary.failed.push(`Fill-up ${fillUp.filledAt}: ${errorMessage(error)}`)
      }
    }
  }

  await queryClient.invalidateQueries({ queryKey: ['vehicles'] })
  await queryClient.invalidateQueries({ queryKey: ['fill-ups'] })
  return summary
}
