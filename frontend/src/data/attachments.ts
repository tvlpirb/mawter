import { openLocalDatabase } from '../local/db'
import type {
  AttachmentEntityType,
  AttachmentKind,
  LocalAttachment,
} from '../local/types'
import { newId } from '../offline/id'
import {
  MAX_ATTACHMENT_BYTES,
  MAX_CAPTION_LENGTH,
  MAX_FILENAME_LENGTH,
  MAX_PROCESSED_IMAGE_BYTES,
} from '../attachments/constants'
import { readBlobBytes } from '../attachments/blob'
import { ensureAttachmentCapacity } from '../attachments/storage'

export type AttachmentFilter = {
  vehicleId?: string
  entityType?: AttachmentEntityType
  entityId?: string
  kind?: AttachmentKind
  search?: string
}

export type NewAttachment = {
  vehicleId: string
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
  thumbnail: Blob | null
}

function filenameFor(value: string): string {
  const cleaned = value.replace(/[\\/]+/g, '_').trim()
  return (cleaned || 'attachment').slice(0, MAX_FILENAME_LENGTH)
}

function captionFor(value: string | null): string | null {
  const cleaned = value?.trim() ?? ''
  return cleaned ? cleaned.slice(0, MAX_CAPTION_LENGTH) : null
}

function isImageMime(mime: string): boolean {
  return mime.startsWith('image/')
}

/** Every attachment in the current workspace, newest first. */
export async function listAttachments(
  filter: AttachmentFilter = {},
): Promise<LocalAttachment[]> {
  try {
    const db = await openLocalDatabase()
    const attachments = await db.getAll('attachments')
    const needle = filter.search?.trim().toLowerCase() ?? ''
    return attachments
      .filter((attachment) => {
        if (
          filter.vehicleId !== undefined &&
          attachment.vehicle_id !== filter.vehicleId
        ) {
          return false
        }
        if (
          filter.entityType !== undefined &&
          attachment.entity_type !== filter.entityType
        ) {
          return false
        }
        if (
          filter.entityId !== undefined &&
          attachment.entity_id !== filter.entityId
        ) {
          return false
        }
        if (filter.kind !== undefined && attachment.kind !== filter.kind) {
          return false
        }
        if (needle) {
          const haystack = `${attachment.caption ?? ''} ${attachment.filename}`.toLowerCase()
          if (!haystack.includes(needle)) {
            return false
          }
        }
        return true
      })
      .sort((a, b) =>
        a.created_at === b.created_at
          ? a.id < b.id
            ? -1
            : 1
          : a.created_at < b.created_at
            ? 1
            : -1,
      )
  } catch {
    return []
  }
}

export async function listAttachmentsForVehicle(
  vehicleId: string,
  databaseName?: string,
): Promise<LocalAttachment[]> {
  try {
    const db = await openLocalDatabase(databaseName)
    const attachments = await db.getAllFromIndex(
      'attachments',
      'by_vehicle',
      vehicleId,
    )
    return attachments.sort((a, b) =>
      a.created_at === b.created_at
        ? a.id < b.id
          ? -1
          : 1
        : a.created_at < b.created_at
          ? 1
          : -1,
    )
  } catch {
    return []
  }
}

export async function listAttachmentsForEntity(
  entityType: AttachmentEntityType,
  entityId: string,
  databaseName?: string,
): Promise<LocalAttachment[]> {
  try {
    const db = await openLocalDatabase(databaseName)
    return await db.getAllFromIndex('attachments', 'by_entity', [
      entityType,
      entityId,
    ])
  } catch {
    return []
  }
}

export async function getAttachment(
  id: string,
): Promise<LocalAttachment | undefined> {
  try {
    const db = await openLocalDatabase()
    return await db.get('attachments', id)
  } catch {
    return undefined
  }
}

export async function getAttachmentFile(sha256: string): Promise<Blob | null> {
  try {
    const db = await openLocalDatabase()
    const file = await db.get('attachment_files', sha256)
    return file ? new Blob([file.data], { type: file.type }) : null
  } catch {
    return null
  }
}

export async function saveAttachment(
  input: NewAttachment,
): Promise<LocalAttachment> {
  const image = isImageMime(input.mimeType)
  const cap = image ? MAX_PROCESSED_IMAGE_BYTES : MAX_ATTACHMENT_BYTES
  if (input.blob.size > cap) {
    throw new Error(
      image
        ? 'The processed image is larger than the 5 MB limit.'
        : 'This file is larger than the 20 MB limit.',
    )
  }
  await ensureAttachmentCapacity(input.blob.size)

  const data = (await readBlobBytes(input.blob)).buffer as ArrayBuffer
  let thumbnailData: ArrayBuffer | null = null
  let thumbnailType: string | null = null
  if (input.thumbnail) {
    thumbnailData = (await readBlobBytes(input.thumbnail))
      .buffer as ArrayBuffer
    thumbnailType = input.thumbnail.type || 'image/webp'
  }

  const now = new Date().toISOString()
  const attachment: LocalAttachment = {
    id: newId(),
    vehicle_id: input.vehicleId,
    entity_type: input.entityType,
    entity_id: input.entityId,
    kind: input.kind,
    filename: filenameFor(input.filename),
    mime_type: input.mimeType,
    size_bytes: input.blob.size,
    sha256: input.sha256,
    width: input.width,
    height: input.height,
    caption: captionFor(input.caption),
    thumbnail_data: thumbnailData,
    thumbnail_type: thumbnailType,
    created_at: now,
    updated_at: now,
    sync_state: 'local',
  }

  const db = await openLocalDatabase()
  const transaction = db.transaction(
    ['attachments', 'attachment_files'],
    'readwrite',
  )
  const files = transaction.objectStore('attachment_files')
  if (!(await files.get(input.sha256))) {
    await files.put({
      sha256: input.sha256,
      data,
      type: input.mimeType,
    })
  }
  await transaction.objectStore('attachments').put(attachment)
  await transaction.done
  return attachment
}

export async function deleteAttachment(id: string): Promise<void> {
  const db = await openLocalDatabase()
  const attachment = await db.get('attachments', id)
  if (!attachment) {
    return
  }
  const transaction = db.transaction(
    ['attachments', 'attachment_files'],
    'readwrite',
  )
  const store = transaction.objectStore('attachments')
  await store.delete(id)
  const remaining = await store.index('by_sha').count(attachment.sha256)
  if (remaining === 0) {
    await transaction
      .objectStore('attachment_files')
      .delete(attachment.sha256)
  }
  await transaction.done
}

async function deleteMany(
  attachments: LocalAttachment[],
  databaseName?: string,
): Promise<void> {
  if (attachments.length === 0) {
    return
  }
  const db = await openLocalDatabase(databaseName)
  const transaction = db.transaction(
    ['attachments', 'attachment_files'],
    'readwrite',
  )
  const store = transaction.objectStore('attachments')
  for (const attachment of attachments) {
    await store.delete(attachment.id)
  }
  const hashes = new Set(attachments.map((attachment) => attachment.sha256))
  for (const sha256 of Array.from(hashes)) {
    const remaining = await store.index('by_sha').count(sha256)
    if (remaining === 0) {
      await transaction.objectStore('attachment_files').delete(sha256)
    }
  }
  await transaction.done
}

export async function deleteAttachmentsForEntity(
  entityType: AttachmentEntityType,
  entityId: string,
  databaseName?: string,
): Promise<void> {
  const attachments = await listAttachmentsForEntity(
    entityType,
    entityId,
    databaseName,
  )
  await deleteMany(attachments, databaseName)
}

export async function deleteAttachmentsForVehicle(
  vehicleId: string,
  databaseName?: string,
): Promise<void> {
  const attachments = await listAttachmentsForVehicle(vehicleId, databaseName)
  await deleteMany(attachments, databaseName)
}

export async function countAttachmentsForVehicle(
  vehicleId: string,
): Promise<Map<string, number>> {
  const attachments = await listAttachmentsForVehicle(vehicleId)
  const counts = new Map<string, number>()
  for (const attachment of attachments) {
    const key = `${attachment.entity_type}:${attachment.entity_id}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/** Remove attachment records whose parent no longer exists. */
export async function cleanupOrphanAttachments(): Promise<number> {
  try {
    const db = await openLocalDatabase()
    const attachments = await db.getAll('attachments')
    const orphans: LocalAttachment[] = []
    for (const attachment of attachments) {
      const parent =
        attachment.entity_type === 'vehicle'
          ? await db.get('vehicles', attachment.entity_id)
          : attachment.entity_type === 'fill_up'
            ? await db.get('fill_ups', attachment.entity_id)
            : await db.get('maintenance', attachment.entity_id)
      if (!parent) {
        orphans.push(attachment)
      }
    }
    await deleteMany(orphans)
    return orphans.length
  } catch {
    return 0
  }
}
