import { ACTION_LABELS, ENTITY_LABELS } from './conflict-diff'
import type { SyncConflict } from '../local/types'

export type ConflictCategory = {
  /** `${action}:${entity}` — stable across renders. */
  key: string
  label: string
  conflicts: SyncConflict[]
}

export type ConflictVehicleGroup = {
  /** Vehicle id, or `unknown` when a record no longer names one. */
  key: string
  vehicleId: string | null
  vehicleName: string
  conflicts: SyncConflict[]
  categories: ConflictCategory[]
}

type NameLookup = (vehicleId: string | null) => string | null

function payloadName(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null
  }
  const name = (payload as Record<string, unknown>).name
  return typeof name === 'string' && name.trim() ? name.trim() : null
}

/** The vehicle a conflict belongs to; vehicle conflicts name themselves. */
export function conflictVehicleId(conflict: SyncConflict): string | null {
  if (conflict.vehicle_id) {
    return conflict.vehicle_id
  }
  return conflict.entity === 'vehicle' ? conflict.entity_id : null
}

export function conflictCategoryLabel(
  conflict: Pick<SyncConflict, 'entity' | 'action'>,
): string {
  return `${ACTION_LABELS[conflict.action] ?? conflict.action} ${
    ENTITY_LABELS[conflict.entity] ?? conflict.entity
  }`
}

export function conflictVehicleName(
  conflicts: SyncConflict[],
  vehicleId: string | null,
  lookup: NameLookup,
): string {
  const localName = vehicleId ? lookup(vehicleId) : null
  if (localName) {
    return localName
  }
  // A vehicle conflict may not have a local vehicle row anymore (for example
  // after a pull pruned it); the snapshots still carry the name.
  for (const conflict of conflicts) {
    if (conflict.entity !== 'vehicle') {
      continue
    }
    const name =
      payloadName(conflict.server_payload) ?? payloadName(conflict.incoming_payload)
    if (name) {
      return name
    }
  }
  return 'Unknown vehicle'
}

/**
 * Group open conflicts by vehicle, then by entity and action. The input order
 * (newest first from the local mirror) is preserved inside each category.
 */
export function groupConflicts(
  conflicts: SyncConflict[],
  lookup: NameLookup,
): ConflictVehicleGroup[] {
  const groups = new Map<string, SyncConflict[]>()
  for (const conflict of conflicts) {
    const vehicleId = conflictVehicleId(conflict)
    const key = vehicleId ?? 'unknown'
    const group = groups.get(key) ?? []
    group.push(conflict)
    groups.set(key, group)
  }

  return Array.from(groups.entries())
    .map(([key, groupConflicts]) => {
      const vehicleId = key === 'unknown' ? null : key
      const categories = new Map<string, SyncConflict[]>()
      for (const conflict of groupConflicts) {
        const categoryKey = `${conflict.action}:${conflict.entity}`
        const category = categories.get(categoryKey) ?? []
        category.push(conflict)
        categories.set(categoryKey, category)
      }
      return {
        key,
        vehicleId,
        vehicleName: conflictVehicleName(groupConflicts, vehicleId, lookup),
        conflicts: groupConflicts,
        categories: Array.from(categories.entries())
          .map(([categoryKey, categoryConflicts]) => ({
            key: categoryKey,
            label: conflictCategoryLabel(categoryConflicts[0]),
            conflicts: categoryConflicts,
          }))
          .sort((left, right) => left.label.localeCompare(right.label)),
      }
    })
    .sort(
      (left, right) =>
        left.vehicleName.localeCompare(right.vehicleName) ||
        left.key.localeCompare(right.key),
    )
}
