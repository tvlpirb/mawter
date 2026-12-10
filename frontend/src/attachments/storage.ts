import { openLocalDatabase } from '../local/db'
import {
  ATTACHMENT_HARD_CAP_BYTES,
  STORAGE_BLOCK_RATIO,
  STORAGE_WARN_RATIO,
} from './constants'

export type AttachmentUsage = {
  count: number
  bytes: number
}

export type BrowserStorage = {
  usage: number | null
  quota: number | null
  persisted: boolean | null
}

const EMPTY_USAGE: AttachmentUsage = { count: 0, bytes: 0 }

/** Attachment metadata count and actual stored bytes in one workspace. */
export async function readAttachmentUsage(
  databaseName?: string,
): Promise<AttachmentUsage> {
  try {
    const db = await openLocalDatabase(databaseName)
    const [attachments, files] = await Promise.all([
      db.getAll('attachments'),
      db.getAll('attachment_files'),
    ])
    return {
      count: attachments.length,
      bytes: files.reduce((sum, file) => sum + file.data.byteLength, 0),
    }
  } catch {
    return EMPTY_USAGE
  }
}

/** The browser's estimate and persistence state, when it exposes them. */
export async function readBrowserStorage(): Promise<BrowserStorage> {
  const storage = globalThis.navigator?.storage
  let usage: number | null = null
  let quota: number | null = null
  let persisted: boolean | null = null
  try {
    if (storage?.estimate) {
      const estimate = await storage.estimate()
      usage = estimate.usage ?? null
      quota = estimate.quota ?? null
    }
  } catch {
    // An unsupported estimate leaves both null.
  }
  try {
    if (storage?.persisted) {
      persisted = await storage.persisted()
    }
  } catch {
    // Leave persistence unknown.
  }
  return { usage, quota, persisted }
}

export type StorageLevel = 'ok' | 'warn' | 'block'

export function storageLevel(
  usage: number | null,
  quota: number | null,
): StorageLevel {
  if (usage === null || quota === null || quota <= 0) {
    return 'ok'
  }
  const ratio = usage / quota
  if (ratio >= STORAGE_BLOCK_RATIO) {
    return 'block'
  }
  if (ratio >= STORAGE_WARN_RATIO) {
    return 'warn'
  }
  return 'ok'
}

/** Throw before storing when the workspace or browser is out of room. */
export async function ensureAttachmentCapacity(
  nextBytes: number,
  databaseName?: string,
): Promise<void> {
  const attachments = await readAttachmentUsage(databaseName)
  if (attachments.bytes + nextBytes > ATTACHMENT_HARD_CAP_BYTES) {
    throw new Error(
      'This workspace has reached its 500 MB attachment limit. Delete an attachment or export a backup first.',
    )
  }
  const browser = await readBrowserStorage()
  if (storageLevel(browser.usage, browser.quota) === 'block') {
    throw new Error(
      'This browser is nearly out of storage. Delete something or export a backup before attaching more.',
    )
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`
}
