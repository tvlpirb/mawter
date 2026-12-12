import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ServerAttachment } from '../src/api/attachments'
import { sha256Hex } from '../src/attachments/hash'
import { setCurrentUserId } from '../src/auth/session'
import { syncAttachments } from '../src/data/attachment-sync'
import {
  deleteAttachment,
  getAttachmentFile,
  listAttachments,
  saveAttachment,
} from '../src/data/attachments'
import {
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'

const VEHICLE_ID = '11111111-1111-4111-8111-111111111111'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function pdf(): Blob {
  return new Blob(['%PDF-1.7\nreceipt'], { type: 'application/pdf' })
}

function remote(id: string, sha256: string): ServerAttachment {
  return {
    id,
    vehicle_id: VEHICLE_ID,
    entity_type: 'vehicle',
    entity_id: VEHICLE_ID,
    kind: 'document',
    filename: 'remote.pdf',
    mime_type: 'application/pdf',
    size_bytes: 20,
    sha256,
    width: null,
    height: null,
    caption: 'Remote invoice',
    server_revision: 8,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  }
}

beforeEach(async () => {
  localStorage.clear()
  saveWorkspaceMode('account')
  setCurrentUserId('user-1')
  await deleteAllLocalDatabases()
  const db = await openLocalDatabase()
  await db.put('vehicles', {
    id: VEHICLE_ID,
    name: 'Daily',
    make: 'Toyota',
    model: 'Corolla',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    sync_state: 'synced',
  })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  clearWorkspaceMode()
  setCurrentUserId(null)
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('attachment sync', () => {
  it('uploads pending evidence and downloads another device’s file', async () => {
    const blob = pdf()
    const localSha = await sha256Hex(blob)
    const local = await saveAttachment({
      vehicleId: VEHICLE_ID,
      entityType: 'vehicle',
      entityId: VEHICLE_ID,
      kind: 'document',
      filename: 'local.pdf',
      caption: null,
      mimeType: 'application/pdf',
      blob,
      sha256: localSha,
      width: null,
      height: null,
      thumbnail: null,
    })
    expect(local.sync_state).toBe('pending')

    const uploaded = remote(local.id, localSha)
    const remoteFile = pdf()
    const remoteSha = await sha256Hex(remoteFile)
    const elsewhere = remote('remote-1', remoteSha)
    let deleted = false

    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input)
      if (url.includes(`/vehicles/${VEHICLE_ID}/attachments`)) {
        if (init?.method === 'POST') {
          return json(uploaded, 201)
        }
        return json({ items: deleted ? [elsewhere] : [uploaded, elsewhere] })
      }
      if (url.includes('/attachments/remote-1/content')) {
        return new Response(remoteFile, {
          headers: { 'Content-Type': 'application/pdf' },
        })
      }
      if (url.includes(`/attachments/${local.id}`) && init?.method === 'DELETE') {
        deleted = true
        return new Response(null, { status: 204 })
      }
      return json({})
    })
    vi.stubGlobal('fetch', fetchMock)

    expect(await syncAttachments()).toBe(true)

    const localRows = await listAttachments({ vehicleId: VEHICLE_ID })
    expect(localRows.map((row) => row.id).sort()).toEqual(
      [local.id, 'remote-1'].sort(),
    )
    const synced = localRows.find((row) => row.id === local.id)
    expect(synced?.sync_state).toBe('synced')
    expect(synced?.server_revision).toBe(8)
    expect(await getAttachmentFile(remoteSha)).not.toBeNull()

    await deleteAttachment(local.id)
    expect(await listAttachments({ vehicleId: VEHICLE_ID })).toHaveLength(1)
    expect(await syncAttachments()).toBe(true)
    expect((await listAttachments()).map((row) => row.id)).toEqual(['remote-1'])
  })

  it('keeps a queued delete when the content transfer is offline', async () => {
    const local = await saveAttachment({
      vehicleId: VEHICLE_ID,
      entityType: 'vehicle',
      entityId: VEHICLE_ID,
      kind: 'document',
      filename: 'offline.pdf',
      caption: null,
      mimeType: 'application/pdf',
      blob: pdf(),
      sha256: await sha256Hex(pdf()),
      width: null,
      height: null,
      thumbnail: null,
    })
    const db = await openLocalDatabase()
    await db.put('attachments', {
      ...local,
      sync_state: 'synced',
      server_revision: 2,
    })
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))))

    await deleteAttachment(local.id)
    const queued = await db.get('attachments', local.id)
    expect(queued?.deleted_at).toBeTruthy()
    expect(queued?.sync_state).toBe('pending')
    expect(
      await getAttachmentFile(local.sha256),
    ).not.toBeNull()
  })
})
