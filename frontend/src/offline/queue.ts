import { get, set } from 'idb-keyval'

import type { FillUpInput, FillUpUpdate } from '../api/fill-ups'
import type { VehicleInput, VehicleUpdate } from '../api/vehicles'
import type { MaintenanceInput, MaintenanceUpdate } from '../api/maintenance'
import type { ReminderInput, ReminderUpdate } from '../api/reminders'
import { userScopedKey } from '../auth/session'

/** Queued writes are stored per account so users never see each other's. */
const keyOf = () => userScopedKey('driveiq.offlineOps')

/** A queued write, replayed against the REST API when back online. */
export type OfflineOp =
  | { id: string; kind: 'create-vehicle'; body: VehicleInput & { id: string } }
  | { id: string; kind: 'update-vehicle'; vehicleId: string; body: VehicleUpdate }
  | { id: string; kind: 'archive-vehicle'; vehicleId: string }
  | { id: string; kind: 'restore-vehicle'; vehicleId: string }
  | { id: string; kind: 'delete-vehicle'; vehicleId: string }
  | {
      id: string
      kind: 'create-fill-up'
      vehicleId: string
      body: FillUpInput & { id: string }
    }
  | {
      id: string
      kind: 'update-fill-up'
      vehicleId: string
      fillUpId: string
      body: FillUpUpdate
    }
  | { id: string; kind: 'delete-fill-up'; vehicleId: string; fillUpId: string }
  | {
      id: string
      kind: 'create-maintenance'
      vehicleId: string
      body: MaintenanceInput & { id: string }
    }
  | {
      id: string
      kind: 'update-maintenance'
      vehicleId: string
      recordId: string
      body: MaintenanceUpdate
    }
  | {
      id: string
      kind: 'delete-maintenance'
      vehicleId: string
      recordId: string
    }
  | {
      id: string
      kind: 'create-reminder'
      vehicleId: string
      body: ReminderInput & { id: string }
    }
  | {
      id: string
      kind: 'update-reminder'
      vehicleId: string
      reminderId: string
      body: ReminderUpdate
    }
  | {
      id: string
      kind: 'delete-reminder'
      vehicleId: string
      reminderId: string
    }

type Listener = () => void

const listeners = new Set<Listener>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

export async function listOps(): Promise<OfflineOp[]> {
  try {
    return (await get<OfflineOp[]>(keyOf())) ?? []
  } catch {
    return []
  }
}

export async function enqueueOp(op: OfflineOp): Promise<void> {
  const ops = await listOps()
  ops.push(op)
  await set(keyOf(), ops)
  notify()
}

export async function removeOp(id: string): Promise<void> {
  const ops = await listOps()
  await set(keyOf(), ops.filter((op) => op.id !== id))
  notify()
}

export async function pendingCount(): Promise<number> {
  return (await listOps()).length
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
