import type { AttachmentKind } from '../local/types'

/** Source file cap before any processing. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
/** Stored image cap after downscaling/encoding. */
export const MAX_PROCESSED_IMAGE_BYTES = 5 * 1024 * 1024
/** Soft warning and hard block for all attachments in one workspace. */
export const ATTACHMENT_SOFT_CAP_BYTES = 250 * 1024 * 1024
export const ATTACHMENT_HARD_CAP_BYTES = 500 * 1024 * 1024
/** Backups above this size need direct-to-disk saving or a per-vehicle split. */
export const IN_MEMORY_BACKUP_LIMIT_BYTES = 250 * 1024 * 1024

export const OPTIMIZED_MAX_EDGE = 1600
export const OPTIMIZED_QUALITY = 0.82
export const FULL_HD_MAX_EDGE = 1920
export const FULL_HD_QUALITY = 0.92
export const THUMBNAIL_MAX_EDGE = 320
export const THUMBNAIL_QUALITY = 0.8

export const STORAGE_WARN_RATIO = 0.75
export const STORAGE_BLOCK_RATIO = 0.9

export const MAX_CAPTION_LENGTH = 200
export const MAX_FILENAME_LENGTH = 180

export const ATTACHMENT_KINDS: { value: AttachmentKind; label: string }[] = [
  { value: 'receipt', label: 'Receipt' },
  { value: 'invoice', label: 'Invoice' },
  { value: 'document', label: 'Document' },
  { value: 'photo', label: 'Photo' },
]
