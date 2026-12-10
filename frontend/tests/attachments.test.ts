import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  countAttachmentsForVehicle,
  deleteAttachment,
  deleteAttachmentsForEntity,
  listAttachments,
  listAttachmentsForEntity,
  listAttachmentsForVehicle,
  saveAttachment,
} from '../src/data/attachments'
import { sha256Hex } from '../src/attachments/hash'
import { sniffFileType } from '../src/attachments/sniff'
import { storageLevel } from '../src/attachments/storage'
import {
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'

const VEHICLE_ID = 'vehicle-1'

function bytes(...values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer
}

function jpegBlob(extra = 'receipt'): Blob {
  return new Blob([bytes(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, extra.length), extra])
}

async function save(
  overrides: Partial<Parameters<typeof saveAttachment>[0]> = {},
) {
  const blob = overrides.blob ?? jpegBlob()
  const sha256 = overrides.sha256 ?? (await sha256Hex(blob))
  return saveAttachment({
    vehicleId: VEHICLE_ID,
    entityType: 'fill_up',
    entityId: 'fill-up-1',
    kind: 'receipt',
    filename: 'receipt.jpg',
    caption: 'Shell receipt',
    mimeType: 'image/jpeg',
    blob,
    sha256,
    width: 800,
    height: 1200,
    thumbnail: new Blob([bytes(1, 2, 3)], { type: 'image/webp' }),
    ...overrides,
  })
}

beforeEach(async () => {
  localStorage.clear()
  saveWorkspaceMode('local')
  await deleteAllLocalDatabases()
})

afterEach(async () => {
  clearWorkspaceMode()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('attachment sniffing', () => {
  it('recognises supported magic bytes only', async () => {
    expect(await sniffFileType(jpegBlob())).toBe('jpeg')
    expect(
      await sniffFileType(
        new Blob([bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)]),
      ),
    ).toBe('png')
    expect(
      await sniffFileType(
        new Blob([
          bytes(
            0x52,
            0x49,
            0x46,
            0x46,
            0,
            0,
            0,
            0,
            0x57,
            0x45,
            0x42,
            0x50,
          ),
        ]),
      ),
    ).toBe('webp')
    expect(await sniffFileType(new Blob(['%PDF-1.7']))).toBe('pdf')
    expect(
      await sniffFileType(
        new Blob([
          bytes(
            0,
            0,
            0,
            0x18,
            0x66,
            0x74,
            0x79,
            0x70,
            0x68,
            0x65,
            0x69,
            0x63,
          ),
        ]),
      ),
    ).toBe('heic')
    expect(await sniffFileType(new Blob(['not a real file']))).toBeNull()
  })
})

describe('attachment hashes and storage levels', () => {
  it('hashes a blob with SHA-256', async () => {
    expect(await sha256Hex(new Blob(['abc']))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('classifies browser storage pressure', () => {
    expect(storageLevel(10, 100)).toBe('ok')
    expect(storageLevel(75, 100)).toBe('warn')
    expect(storageLevel(90, 100)).toBe('block')
    expect(storageLevel(null, 100)).toBe('ok')
  })
})

describe('local attachment repository', () => {
  it('stores metadata and bytes, lists, counts, and deletes', async () => {
    const saved = await save()
    expect(saved.caption).toBe('Shell receipt')
    expect(saved.sync_state).toBe('local')

    expect(await listAttachmentsForVehicle(VEHICLE_ID)).toHaveLength(1)
    expect(
      await listAttachmentsForEntity('fill_up', 'fill-up-1'),
    ).toHaveLength(1)
    expect(await listAttachments({ search: 'shell' })).toHaveLength(1)
    expect(await listAttachments({ search: 'nothing' })).toHaveLength(0)
    expect(
      (await countAttachmentsForVehicle(VEHICLE_ID)).get(
        'fill_up:fill-up-1',
      ),
    ).toBe(1)

    await deleteAttachment(saved.id)
    expect(await listAttachmentsForVehicle(VEHICLE_ID)).toHaveLength(0)
    const db = await openLocalDatabase()
    expect(await db.count('attachment_files')).toBe(0)
  })

  it('shares identical processed bytes by hash', async () => {
    const first = await save()
    const second = await save({ entityId: 'fill-up-2' })
    expect(second.sha256).toBe(first.sha256)
    const db = await openLocalDatabase()
    expect(await db.count('attachment_files')).toBe(1)
    expect(await db.count('attachments')).toBe(2)

    await deleteAttachment(first.id)
    expect(await db.count('attachment_files')).toBe(1)
    await deleteAttachment(second.id)
    expect(await db.count('attachment_files')).toBe(0)
  })

  it('removes all attachments for an entity', async () => {
    await save()
    await save({ entityId: 'fill-up-2' })
    await deleteAttachmentsForEntity('fill_up', 'fill-up-1')
    expect(
      await listAttachmentsForEntity('fill_up', 'fill-up-1'),
    ).toHaveLength(0)
    expect(
      await listAttachmentsForEntity('fill_up', 'fill-up-2'),
    ).toHaveLength(1)
  })

  it('trims captions to the limit', async () => {
    const saved = await save({ caption: 'x'.repeat(250) })
    expect(saved.caption).toHaveLength(200)
  })
})
