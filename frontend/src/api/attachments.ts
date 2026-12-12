import { apiRequest, ApiError } from './client'
import { resolveApiBaseUrl } from './config'
import { getAuthToken } from '../auth/token'
import type {
  AttachmentEntityType,
  AttachmentKind,
} from '../local/types'

export type ServerAttachment = {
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
  server_revision: number
  created_at: string
  updated_at: string
}

export type UploadAttachmentInput = {
  id: string
  entityType: AttachmentEntityType
  entityId: string
  kind: AttachmentKind
  filename: string
  caption: string | null
  mimeType: string
  blob: Blob
  sha256: string
  width: number | null
  height: number | null
}

export async function listServerAttachments(
  vehicleId: string,
): Promise<ServerAttachment[]> {
  const body = await apiRequest<{ items: ServerAttachment[] }>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/attachments`,
  )
  return body.items
}

export function uploadServerAttachment(
  vehicleId: string,
  input: UploadAttachmentInput,
): Promise<ServerAttachment> {
  const form = new FormData()
  form.append('file', input.blob, input.filename)
  form.append('id', input.id)
  form.append('entity_type', input.entityType)
  form.append('entity_id', input.entityId)
  form.append('kind', input.kind)
  form.append('sha256', input.sha256)
  if (input.caption) {
    form.append('caption', input.caption)
  }
  if (input.width !== null) {
    form.append('width', String(input.width))
  }
  if (input.height !== null) {
    form.append('height', String(input.height))
  }
  return apiRequest<ServerAttachment>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/attachments`,
    { method: 'POST', body: form },
  )
}

export async function downloadServerAttachment(
  attachmentId: string,
): Promise<Blob> {
  const headers = new Headers()
  const token = await getAuthToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  const response = await fetch(
    `${resolveApiBaseUrl()}/api/v1/attachments/${encodeURIComponent(attachmentId)}/content`,
    { headers },
  )
  if (!response.ok) {
    throw new ApiError(response.status, 'Could not download the attachment.')
  }
  return response.blob()
}

export function deleteServerAttachment(attachmentId: string): Promise<void> {
  return apiRequest<void>(
    `/api/v1/attachments/${encodeURIComponent(attachmentId)}`,
    { method: 'DELETE' },
  )
}
