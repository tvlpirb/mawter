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
import {
  mirrorFillUp,
  mirrorMaintenance,
  mirrorReminder,
  mirrorVehicle,
  removeLocalFillUp,
  removeLocalMaintenance,
  removeLocalReminder,
  removeLocalVehicle,
} from '../data/repository'
import { isLocalWorkspace } from '../local/workspace'
import { queryClient } from '../query-client'
import { listOutbox, removeOp, type OfflineOp } from './queue'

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
      await mirrorVehicle(await createVehicle(op.body))
      return
    case 'update-vehicle':
      await mirrorVehicle(await updateVehicle(op.vehicleId, op.body))
      return
    case 'archive-vehicle':
      await mirrorVehicle(await archiveVehicle(op.vehicleId))
      return
    case 'restore-vehicle':
      await mirrorVehicle(await restoreVehicle(op.vehicleId))
      return
    case 'delete-vehicle':
      await deleteVehicle(op.vehicleId).catch(ignoreNotFound)
      await removeLocalVehicle(op.vehicleId)
      return
    case 'create-fill-up':
      await mirrorFillUp(await createFillUp(op.vehicleId, op.body))
      return
    case 'update-fill-up':
      await mirrorFillUp(
        await updateFillUp(op.vehicleId, op.fillUpId, op.body),
      )
      return
    case 'delete-fill-up':
      await deleteFillUp(op.vehicleId, op.fillUpId).catch(ignoreNotFound)
      await removeLocalFillUp(op.fillUpId)
      return
    case 'create-maintenance':
      await mirrorMaintenance(
        await createMaintenance(op.vehicleId, op.body),
      )
      return
    case 'update-maintenance':
      await mirrorMaintenance(
        await updateMaintenance(op.vehicleId, op.recordId, op.body),
      )
      return
    case 'delete-maintenance':
      await deleteMaintenance(op.vehicleId, op.recordId).catch(ignoreNotFound)
      await removeLocalMaintenance(op.recordId)
      return
    case 'create-reminder':
      await mirrorReminder(await createReminder(op.vehicleId, op.body))
      return
    case 'update-reminder':
      await mirrorReminder(
        await updateReminder(op.vehicleId, op.reminderId, op.body),
      )
      return
    case 'delete-reminder':
      await deleteReminder(op.vehicleId, op.reminderId).catch(ignoreNotFound)
      await removeLocalReminder(op.reminderId)
      return
  }
}

let inFlight: Promise<number> | null = null

/**
 * Replay queued account writes in order; stops at the first failure.
 * Local-only workspaces never call the API, so their outbox is left untouched
 * for the later account-linking phase.
 */
export function runSync(): Promise<number> {
  if (isLocalWorkspace()) {
    return Promise.resolve(0)
  }
  if (inFlight) {
    return inFlight
  }
  inFlight = doSync().finally(() => {
    inFlight = null
  })
  return inFlight
}

async function doSync(): Promise<number> {
  const records = (await listOutbox()).filter((record) => record.syncable)
  let synced = 0
  for (const record of records) {
    try {
      await replay(record.op)
      await removeOp(record.id)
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
