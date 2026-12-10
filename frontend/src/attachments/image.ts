import {
  FULL_HD_MAX_EDGE,
  FULL_HD_QUALITY,
  MAX_PROCESSED_IMAGE_BYTES,
  OPTIMIZED_MAX_EDGE,
  OPTIMIZED_QUALITY,
  THUMBNAIL_MAX_EDGE,
  THUMBNAIL_QUALITY,
} from './constants'
import { sniffFileType } from './sniff'

export type PreparedImage = {
  source: ImageBitmap | HTMLImageElement
  width: number
  height: number
  dispose: () => void
}

export type ProcessedImage = {
  blob: Blob
  mimeType: string
  width: number
  height: number
}

async function decodeWithBitmap(blob: Blob): Promise<PreparedImage | null> {
  if (typeof createImageBitmap !== 'function') {
    return null
  }
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(blob, {
      imageOrientation: 'from-image',
    })
  } catch {
    try {
      bitmap = await createImageBitmap(blob)
    } catch {
      return null
    }
  }
  return {
    source: bitmap,
    width: bitmap.width,
    height: bitmap.height,
    dispose: () => bitmap.close(),
  }
}

async function decodeWithImageElement(blob: Blob): Promise<PreparedImage | null> {
  if (typeof Image === 'undefined') {
    return null
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('Image decode failed'))
      element.src = url
    })
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      dispose: () => URL.revokeObjectURL(url),
    }
  } catch {
    URL.revokeObjectURL(url)
    return null
  }
}

async function convertHeic(blob: Blob): Promise<Blob> {
  const { heicTo } = await import('heic-to')
  return heicTo({ blob, type: 'image/jpeg', quality: 0.95 })
}

/**
 * Decode an image once, applying EXIF orientation where the browser exposes
 * it. HEIC falls back to a lazy WASM decoder when neither native path works.
 */
export async function prepareImage(blob: Blob): Promise<PreparedImage> {
  const type = await sniffFileType(blob)
  if (type === null || type === 'pdf') {
    throw new Error('Only JPEG, PNG, WebP, HEIC, or PDF files can be attached.')
  }

  const direct =
    (await decodeWithBitmap(blob)) ?? (await decodeWithImageElement(blob))
  if (direct) {
    return direct
  }

  if (type === 'heic') {
    const converted = await convertHeic(blob)
    const prepared =
      (await decodeWithBitmap(converted)) ??
      (await decodeWithImageElement(converted))
    if (prepared) {
      return prepared
    }
  }

  throw new Error('This image could not be read. Try a JPEG or PNG.')
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  const webp = await canvasToBlob(canvas, 'image/webp', quality)
  if (webp && webp.type === 'image/webp') {
    return webp
  }
  const jpeg = await canvasToBlob(canvas, 'image/jpeg', quality)
  if (jpeg) {
    return jpeg
  }
  throw new Error('This browser could not encode the image.')
}

async function draw(
  prepared: PreparedImage,
  width: number,
  height: number,
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('This browser cannot process images.')
  }
  // A white base keeps transparent PNGs legible in JPEG output.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(prepared.source, 0, 0, width, height)
  return canvas
}

/**
 * Downscale and re-encode an image. Re-encoding through a canvas is what
 * removes EXIF, GPS, and camera metadata; the original is never kept.
 */
export async function renderImage(
  prepared: PreparedImage,
  maxEdge: number,
  quality: number,
  maxBytes: number,
): Promise<ProcessedImage> {
  const scale = Math.min(1, maxEdge / Math.max(prepared.width, prepared.height))
  let width = Math.max(1, Math.round(prepared.width * scale))
  let height = Math.max(1, Math.round(prepared.height * scale))

  const qualitySteps = [quality, 0.85, 0.8, 0.72, 0.65, 0.55]
  for (let shrink = 0; shrink < 6; shrink += 1) {
    const canvas = await draw(prepared, width, height)
    for (const step of qualitySteps) {
      const blob = await encodeCanvas(canvas, step)
      if (blob.size <= maxBytes) {
        return {
          blob,
          mimeType: blob.type,
          width,
          height,
        }
      }
    }
    width = Math.max(1, Math.round(width * 0.85))
    height = Math.max(1, Math.round(height * 0.85))
  }

  throw new Error(
    'This image is still too large after optimisation. Try a smaller photo.',
  )
}

export function renderOptimized(prepared: PreparedImage): Promise<ProcessedImage> {
  return renderImage(
    prepared,
    OPTIMIZED_MAX_EDGE,
    OPTIMIZED_QUALITY,
    MAX_PROCESSED_IMAGE_BYTES,
  )
}

export function renderFullHd(prepared: PreparedImage): Promise<ProcessedImage> {
  return renderImage(
    prepared,
    FULL_HD_MAX_EDGE,
    FULL_HD_QUALITY,
    MAX_PROCESSED_IMAGE_BYTES,
  )
}

export async function renderThumbnail(
  prepared: PreparedImage,
): Promise<Blob> {
  const scale = Math.min(
    1,
    THUMBNAIL_MAX_EDGE / Math.max(prepared.width, prepared.height),
  )
  const width = Math.max(1, Math.round(prepared.width * scale))
  const height = Math.max(1, Math.round(prepared.height * scale))
  const canvas = await draw(prepared, width, height)
  return encodeCanvas(canvas, THUMBNAIL_QUALITY)
}
