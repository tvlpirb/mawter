import { ApiError } from '../api/client'
import {
  deleteServerAttachment,
  downloadServerAttachment,
  listServerAttachments,
  uploadServerAttachment,
} from '../api/attachments'
import { getCurrentUserId } from '../auth/session'
import { openLocalDatabase } from '../local/db'
import type { LocalAttachment } from '../local/types'
import { isLocalWorkspace } from '../local/workspace'
import { prepareImage, renderThumbnail } from '../attachments/image'
import { getAttachmentFile } from './attachments'

let inFlight: Promise<boolean> | null = null

async function deleteLocalRow(
  attachment: LocalAttachment,
): Promise<void> {
  const db = await openLocalDatabase()
  const transaction = db.transaction(
    ['attachments', 'attachment_files'],
    'readwrite',
  )
  const store = transaction.objectStore('attachments')
  await store.delete(attachment.id)
  const remaining = await store.index('by_sha').count(attachment.sha256)
  if (remaining === 0) {
    await transaction
      .objectStore('attachment_files')
      .delete(attachment.sha256)
  }
  await transaction.done
}

async function uploadPending(): Promise<boolean> {
  const db = await openLocalDatabase()
  const attachments = (await db.getAll('attachments')).filter(
    (attachment) => !attachment.deleted_at,
  )
  let changed = false
  for (const attachment of attachments) {
    if (attachment.sync_state === 'synced') {
      continue
    }
    const blob = await getAttachmentFile(attachment.sha256)
    if (!blob) {
      await db.put('attachments', {
        ...attachment,
        sync_state: 'failed',
        sync_error: 'The local file is missing.',
      })
      changed = true
      continue
    }
    try {
      const uploaded = await uploadServerAttachment(attachment.vehicle_id, {
        id: attachment.id,
        entityType: attachment.entity_type,
        entityId: attachment.entity_id,
        kind: attachment.kind,
        filename: attachment.filename,
        caption: attachment.caption,
        mimeType: attachment.mime_type,
        blob,
        sha256: attachment.sha256,
        width: attachment.width,
        height: attachment.height,
      })
      await db.put('attachments', {
        ...attachment,
        ...uploaded,
        thumbnail_data: attachment.thumbnail_data,
        thumbnail_type: attachment.thumbnail_type,
        sync_state: 'synced',
        server_revision: uploaded.server_revision,
        deleted_at: null,
        sync_error: null,
      })
      changed = true
    } catch (error) {
      if (
        error instanceof ApiError &&
        [403, 404, 409, 413, 422].includes(error.status)
      ) {
        await db.put('attachments', {
          ...attachment,
          sync_state: 'failed',
          sync_error: error.detail,
        })
        changed = true
      }
      // Network/5xx errors stay pending for the next pass.
    }
  }
  return changed
}

async function flushDeletes(): Promise<boolean> {
  const db = await openLocalDatabase()
  const tombstones = (await db.getAll('attachments')).filter(
    (attachment) => Boolean(attachment.deleted_at),
  )
  let changed = false
  for (const attachment of tombstones) {
    try {
      await deleteServerAttachment(attachment.id)
      await deleteLocalRow(attachment)
      changed = true
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        // Never uploaded, or another device already removed it.
        await deleteLocalRow(attachment)
        changed = true
      }
      // Network/5xx errors keep the tombstone for the next pass.
    }
  }
  return changed
}

async function downloadRemote(): Promise<boolean> {
  const db = await openLocalDatabase()
  const vehicles = await db.getAll('vehicles')
  let changed = false
  for (const vehicle of vehicles) {
    let remote
    try {
      remote = await listServerAttachments(vehicle.id)
    } catch {
      continue
    }
    const remoteIds = new Set(remote.map((entry) => entry.id))
    const locals = await db.getAllFromIndex(
      'attachments',
      'by_vehicle',
      vehicle.id,
    )
    for (const local of locals) {
      if (
        local.sync_state === 'synced' &&
        !local.deleted_at &&
        !remoteIds.has(local.id)
      ) {
        await deleteLocalRow(local)
        changed = true
      }
    }

    for (const entry of remote) {
      const local = await db.get('attachments', entry.id)
      if (local?.deleted_at) {
        continue
      }
      const row = {
        ...(local ?? {}),
        id: entry.id,
        vehicle_id: entry.vehicle_id,
        entity_type: entry.entity_type,
        entity_id: entry.entity_id,
        kind: entry.kind,
        filename: entry.filename,
        mime_type: entry.mime_type,
        size_bytes: entry.size_bytes,
        sha256: entry.sha256,
        width: entry.width,
        height: entry.height,
        caption: entry.caption,
        thumbnail_data: local?.thumbnail_data ?? null,
        thumbnail_type: local?.thumbnail_type ?? null,
        created_at: entry.created_at,
        updated_at: entry.updated_at,
        sync_state: 'synced',
        server_revision: entry.server_revision,
        deleted_at: null,
        sync_error: null,
      } satisfies LocalAttachment
      await db.put('attachments', row)
      let file = await db.get('attachment_files', entry.sha256)
      let downloaded: Blob | null = null
      if (!file) {
        try {
          downloaded = await downloadServerAttachment(entry.id)
          file = {
            sha256: entry.sha256,
            data: await downloaded.arrayBuffer(),
            type: downloaded.type || entry.mime_type,
          }
          await db.put('attachment_files', file)
        } catch {
          // Metadata is still useful; content retries on the next pass.
        }
      }
      if (
        !row.thumbnail_data &&
        entry.mime_type.startsWith('image/') &&
        (downloaded || file)
      ) {
        try {
          const source =
            downloaded ??
            new Blob([file!.data], { type: file!.type || entry.mime_type })
          const prepared = await prepareImage(source)
          const thumbnail = await renderThumbnail(prepared)
          await db.put('attachments', {
            ...row,
            thumbnail_data: await thumbnail.arrayBuffer(),
            thumbnail_type: thumbnail.type || 'image/webp',
          })
          prepared.dispose()
        } catch {
          // The file icon remains the fallback.
        }
      }
      changed = true
    }
  }
  return changed
}

/**
 * Upload pending attachments, apply queued deletes, then reconcile server
 * metadata into the local store. Safe to call on startup, focus, reconnects,
 * and after an attachment write.
 */
export function syncAttachments(): Promise<boolean> {
  if (inFlight) {
    return inFlight
  }
  if (isLocalWorkspace() || !getCurrentUserId()) {
    return Promise.resolve(false)
  }
  inFlight = (async () => {
    const uploaded = await uploadPending()
    const deleted = await flushDeletes()
    const downloaded = await downloadRemote()
    return uploaded || deleted || downloaded
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}
