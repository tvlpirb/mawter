import { readBlobBytes } from './blob'

export type AttachmentFileType =
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'heic'
  | 'pdf'

export const ATTACHMENT_MIME: Record<AttachmentFileType, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  pdf: 'application/pdf',
}

const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
])

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let value = ''
  for (let index = start; index < end; index += 1) {
    value += String.fromCharCode(bytes[index] ?? 0)
  }
  return value
}

/**
 * Decide the real file type from magic bytes. Extensions and browser-provided
 * MIME types are not trusted.
 */
export async function sniffFileType(
  file: Blob,
): Promise<AttachmentFileType | null> {
  const head = await readBlobBytes(file.slice(0, 32))
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return 'jpeg'
  }
  if (
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47 &&
    head[4] === 0x0d &&
    head[5] === 0x0a &&
    head[6] === 0x1a &&
    head[7] === 0x0a
  ) {
    return 'png'
  }
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') {
    return 'webp'
  }
  if (ascii(head, 0, 5) === '%PDF-') {
    return 'pdf'
  }
  if (ascii(head, 4, 8) === 'ftyp' && HEIC_BRANDS.has(ascii(head, 8, 12))) {
    return 'heic'
  }
  return null
}
