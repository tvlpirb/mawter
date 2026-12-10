import { apiRequest } from './client'
import type { SyncAction, SyncEntity } from '../local/types'

/** A changed record delivered by an incremental pull page. */
export type SyncChange = {
  entity: SyncEntity
  id: string
  vehicle_id: string | null
  revision: number
  deleted: boolean
  payload: Record<string, unknown> | null
}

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
  server_payload: Record<string, unknown> | null
  incoming_payload: Record<string, unknown> | null
  status: 'open' | 'resolved'
  resolution: 'server' | 'local' | null
  resolved_at: string | null
  created_at: string
}

export type SyncResolvedSummary = {
  id: string
  entity: SyncEntity
  entity_id: string
  action: string
  choice: 'server' | 'local'
  resolved_at: string
}

export type SyncPullResponse = {
  changes: SyncChange[]
  next_cursor: number
  has_more: boolean
  access_version: number
  scope: string[]
  reset_required: boolean
  conflicts: SyncConflict[]
  resolved_conflicts: SyncResolvedSummary[]
  retention_cutoff: string
}

export type PushOperation = {
  operation_id: string
  entity: SyncEntity
  action: SyncAction
  entity_id: string
  vehicle_id: string | null
  base_revision: number | null
  payload: Record<string, unknown> | null
}

export type PushResultStatus =
  | 'applied'
  | 'duplicate'
  | 'conflict'
  | 'quarantined'
  | 'rejected'

export type PushResult = {
  operation_id: string
  entity: SyncEntity
  entity_id: string
  status: PushResultStatus
  code: string | null
  message: string | null
  record: Record<string, unknown> | null
  revision: number | null
  conflict: SyncConflict | null
}

export type SyncPushResponse = {
  results: PushResult[]
}

export type ConflictResolution = {
  conflict: SyncConflict
  record: Record<string, unknown> | null
  deleted: boolean
  revision: number | null
}

export type PullParams = {
  cursor?: number | null
  accessVersion?: number | null
  limit?: number
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      search.set(key, String(value))
    }
  }
  const rendered = search.toString()
  return rendered ? `?${rendered}` : ''
}

export function pullChanges(params: PullParams = {}): Promise<SyncPullResponse> {
  return apiRequest<SyncPullResponse>(
    `/api/v1/sync/pull${query({
      cursor: params.cursor ?? undefined,
      access_version: params.accessVersion ?? undefined,
      limit: params.limit,
    })}`,
  )
}

export function pushOperations(
  operations: PushOperation[],
): Promise<SyncPushResponse> {
  return apiRequest<SyncPushResponse>('/api/v1/sync/push', {
    method: 'POST',
    body: JSON.stringify({ operations }),
  })
}

export function resolveConflict(
  conflictId: string,
  choice: 'server' | 'local',
): Promise<ConflictResolution> {
  return apiRequest<ConflictResolution>(
    `/api/v1/sync/conflicts/${encodeURIComponent(conflictId)}/resolve`,
    { method: 'POST', body: JSON.stringify({ choice }) },
  )
}
