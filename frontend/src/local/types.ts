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
 * Local records keep the API entity shape and add the fields sync needs. They
 * are written from the first schema version so later phases do not have to
 * migrate every record.
 */
export type SyncState =
  | 'local'
  | 'pending'
  | 'synced'
  | 'conflict'
  | 'quarantined'
  | 'failed'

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

export type OutboxStatus = 'pending' | 'sending' | 'failed'

export type SyncEntity = 'vehicle' | 'fill_up' | 'maintenance' | 'reminder'

export type SyncAction = 'create' | 'update' | 'delete' | 'archive' | 'restore'

export type OutboxRecord = {
  /** Auto-incremented by IndexedDB; insertion order is replay order. */
  seq?: number
  /** Stable operation id, also used for idempotent replay. */
  id: string
  op: OfflineOp
  created_at: string
  /**
   * Local-only workspaces keep ops so a later account link can upload them.
   * They are never replayed against the API until that link exists.
   */
  syncable: boolean
  /** Entity family and identity, used for coalescing and rebasing. */
  entity: SyncEntity
  entity_id: string
  vehicle_id: string | null
  action: SyncAction
  /** The revision the edit was based on; null for creates. */
  base_revision: number | null
  /**
   * Captured row state for an operation that must outlive the local row,
   * such as the archive that precedes an offline vehicle delete.
   */
  snapshot?: unknown
  attempts: number
  last_error: string | null
  status: OutboxStatus
}

/** The server-owned conflict shape, mirrored locally for review. */
export type SyncConflict = {
  id: string
  entity: SyncEntity
  entity_id: string
  vehicle_id: string | null
  action: string
  base_revision: number | null
  server_revision: number | null
  server_deleted: boolean
  incoming_deleted: boolean
  server_payload: unknown | null
  incoming_payload: unknown | null
  status: 'open' | 'resolved'
  resolution: 'server' | 'local' | null
  resolved_at: string | null
  created_at: string
}

export type QuarantinedRecord = {
  id: string
  vehicle_id: string
  reason: string
  record: unknown
  created_at: string
  resolved_at?: string | null
}

/* -------------------------------------------------------------------------- */
/* Attachments (stage 1: device-only)                                         */
/* -------------------------------------------------------------------------- */

export type AttachmentEntityType = 'vehicle' | 'fill_up' | 'maintenance'

export type AttachmentKind = 'receipt' | 'invoice' | 'document' | 'photo'

/** Local attachment upload state; local-only workspaces stay `local`. */
export type AttachmentSyncState = 'local' | 'pending' | 'synced' | 'failed'

/**
 * A sanitized file attached to a vehicle, fill-up, or maintenance record.
 * Bytes are local-only and content-addressed; the record keeps a small
 * thumbnail for images and never a remote URL.
 */
export type LocalAttachment = {
  id: string
  vehicle_id: string
  entity_type: AttachmentEntityType
  entity_id: string
  kind: AttachmentKind
  filename: string
  mime_type: string
  size_bytes: number
  sha256: string
  width: number | null
  height: number | null
  caption: string | null
  /** Small image preview; ArrayBuffer keeps IndexedDB ports consistent. */
  thumbnail_data: ArrayBuffer | null
  thumbnail_type: string | null
  created_at: string
  updated_at: string
  sync_state: AttachmentSyncState
  server_revision?: number | null
  deleted_at?: string | null
  sync_error?: string | null
}

/** Content-addressed bytes shared by identical processed files. */
export type AttachmentFile = {
  sha256: string
  data: ArrayBuffer
  type: string
}
