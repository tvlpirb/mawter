import { readBlobBytes } from './blob'

/** SHA-256 of a blob as lowercase hex. Used for dedupe and backup filenames. */
export async function sha256Hex(blob: Blob): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error('This browser cannot verify attachment contents.')
  }
  const bytes = await readBlobBytes(blob)
  const digest = await subtle.digest(
    'SHA-256',
    bytes.buffer as ArrayBuffer,
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}
