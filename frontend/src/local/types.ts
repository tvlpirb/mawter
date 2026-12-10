import type { FillUp, FillUpInput, FillUpUpdate } from '../api/fill-ups'
import type {
  MaintenanceInput,
  MaintenanceRecord,
  MaintenanceUpdate,
} from '../api/maintenance'
import type {
  MaintenanceReminder,
  ReminderInput,
  ReminderUpdate,
} from '../api/reminders'
import type { Vehicle, VehicleInput, VehicleUpdate } from '../api/vehicles'

/**
 * Local records keep the API entity shape and add the fields later sync
 * phases need. They are written from the first schema version so phase 2/3
 * do not have to migrate every record.
 */
export type SyncState = 'local' | 'pending' | 'synced' | 'conflict' | 'quarantined'

export type SyncMetadata = {
  /** Server-assigned revision (phase 3). */
  server_revision?: number | null
  /** Tombstone marker when a record is deleted for sync purposes. */
  deleted_at?: string | null
  /** Local lifecycle used by the sync UI. */
  sync_state?: SyncState
}

export type LocalVehicle = Vehicle & SyncMetadata
export type LocalFillUp = FillUp & SyncMetadata
export type LocalMaintenanceRecord = MaintenanceRecord & SyncMetadata
export type LocalReminder = MaintenanceReminder & SyncMetadata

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

export type OutboxRecord = {
  /** Auto-incremented by IndexedDB; insertion order is replay order. */
  seq?: number
  /** Stable operation id, also used for idempotent replay later. */
  id: string
  op: OfflineOp
  created_at: string
  /**
   * Local-only workspaces keep ops so a later account link can upload them.
   * They are never replayed against the API until that link exists.
   */
  syncable: boolean
}

export type SyncConflict = {
  id: string
  entity: 'vehicle' | 'fill_up' | 'maintenance' | 'reminder'
  entity_id: string
  vehicle_id: string | null
  server_version: unknown
  local_version: unknown
  created_at: string
  resolved_at?: string | null
}

export type QuarantinedRecord = {
  id: string
  vehicle_id: string
  reason: string
  record: unknown
  created_at: string
  resolved_at?: string | null
}
