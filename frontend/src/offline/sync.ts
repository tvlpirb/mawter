import { ApiError } from '../api/client'
import {
  archiveVehicle,
  createVehicle,
  deleteVehicle,
  restoreVehicle,
  updateVehicle,
} from '../api/vehicles'
import {
  createFillUp,
  deleteFillUp,
  updateFillUp,
} from '../api/fill-ups'
import {
  createMaintenance,
  deleteMaintenance,
  updateMaintenance,
} from '../api/maintenance'
import {
  createReminder,
  deleteReminder,
  updateReminder,
} from '../api/reminders'
import { queryClient } from '../query-client'
import { listOps, removeOp, type OfflineOp } from './queue'

/** A delete replay is already satisfied if the record is gone. */
function ignoreNotFound(error: unknown): void {
  if (error instanceof ApiError && error.status === 404) {
    return
  }
  throw error
}

async function replay(op: OfflineOp): Promise<void> {
  switch (op.kind) {
    case 'create-vehicle':
      await createVehicle(op.body)
      return
    case 'update-vehicle':
      await updateVehicle(op.vehicleId, op.body)
      return
    case 'archive-vehicle':
      await archiveVehicle(op.vehicleId)
      return
    case 'restore-vehicle':
      await restoreVehicle(op.vehicleId)
      return
    case 'delete-vehicle':
      await deleteVehicle(op.vehicleId).catch(ignoreNotFound)
      return
    case 'create-fill-up':
      await createFillUp(op.vehicleId, op.body)
      return
    case 'update-fill-up':
      await updateFillUp(op.vehicleId, op.fillUpId, op.body)
      return
    case 'delete-fill-up':
      await deleteFillUp(op.vehicleId, op.fillUpId).catch(ignoreNotFound)
      return
    case 'create-maintenance':
      await createMaintenance(op.vehicleId, op.body)
      return
    case 'update-maintenance':
      await updateMaintenance(op.vehicleId, op.recordId, op.body)
      return
    case 'delete-maintenance':
      await deleteMaintenance(op.vehicleId, op.recordId).catch(ignoreNotFound)
      return
    case 'create-reminder':
      await createReminder(op.vehicleId, op.body)
      return
    case 'update-reminder':
      await updateReminder(op.vehicleId, op.reminderId, op.body)
      return
    case 'delete-reminder':
      await deleteReminder(op.vehicleId, op.reminderId).catch(ignoreNotFound)
      return
  }
}

let inFlight: Promise<number> | null = null

/** Replay queued writes in order; stops at the first failure. */
export function runSync(): Promise<number> {
  if (inFlight) {
    return inFlight
  }
  inFlight = doSync().finally(() => {
    inFlight = null
  })
  return inFlight
}

async function doSync(): Promise<number> {
  const ops = await listOps()
  let synced = 0
  for (const op of ops) {
    try {
      await replay(op)
      await removeOp(op.id)
      synced += 1
    } catch {
      break
    }
  }
  if (synced > 0) {
    await queryClient.invalidateQueries({ queryKey: ['vehicles'] })
    await queryClient.invalidateQueries({ queryKey: ['fill-ups'] })
    await queryClient.invalidateQueries({ queryKey: ['maintenance'] })
    await queryClient.invalidateQueries({ queryKey: ['reminders'] })
  }
  return synced
}
