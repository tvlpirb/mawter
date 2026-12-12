import { useEffect, useMemo, useRef, useState } from 'react'

import { AttachmentThumbnail } from './AttachmentThumbnail'

import { errorMessage } from '../api/client'
import {
  useDeleteAttachment,
  useSaveAttachment,
  useVehicleAttachments,
} from '../api/queries'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Modal } from '../components/Modal'
import { formatDateShort } from '../dates'
import type {
  AttachmentEntityType,
  AttachmentKind,
  LocalAttachment,
} from '../local/types'
import {
  ATTACHMENT_KINDS,
  MAX_ATTACHMENT_BYTES,
  MAX_CAPTION_LENGTH,
  OPTIMIZED_MAX_EDGE,
  FULL_HD_MAX_EDGE,
} from './constants'
import { sha256Hex } from './hash'
import {
  prepareImage,
  renderFullHd,
  renderOptimized,
  renderThumbnail,
  type PreparedImage,
  type ProcessedImage,
} from './image'
import { sniffFileType } from './sniff'
import { attachmentStatusLabel } from './status'
import { formatBytes } from './storage'
import { isLocalWorkspace } from '../local/workspace'
import { AttachmentViewer } from './AttachmentViewer'

type ImageDraft = {
  type: 'image'
  filename: string
  prepared: PreparedImage
  optimized: ProcessedImage
  optimizedSha256: string
  fullHd: ProcessedImage | null
  fullHdSha256: string | null
  thumbnail: Blob
  mode: 'optimized' | 'full'
}

type PdfDraft = {
  type: 'pdf'
  filename: string
  blob: Blob
  sha256: string
}

type Draft = ImageDraft | PdfDraft

type Props = {
  open: boolean
  onClose: () => void
  vehicleId: string
  entityType: AttachmentEntityType
  entityId: string
  entityLabel: string
  defaultKind: AttachmentKind
  readOnly?: boolean
}

function selectedImage(draft: ImageDraft): {
  image: ProcessedImage
  sha256: string
} {
  if (draft.mode === 'full' && draft.fullHd && draft.fullHdSha256) {
    return { image: draft.fullHd, sha256: draft.fullHdSha256 }
  }
  return { image: draft.optimized, sha256: draft.optimizedSha256 }
}

/** Attach, review, view, and remove files for one record. */
export function AttachmentsDialog({
  open,
  onClose,
  vehicleId,
  entityType,
  entityId,
  entityLabel,
  defaultKind,
  readOnly = false,
}: Props) {
  const attachmentsQuery = useVehicleAttachments(vehicleId)
  const saveAttachment = useSaveAttachment()
  const deleteAttachment = useDeleteAttachment()
  const inputRef = useRef<HTMLInputElement>(null)
  const draftRef = useRef<Draft | null>(null)

  const [draft, setDraft] = useState<Draft | null>(null)
  const [caption, setCaption] = useState('')
  const [kind, setKind] = useState<AttachmentKind>(defaultKind)
  const [processing, setProcessing] = useState(false)
  const [fullHdBusy, setFullHdBusy] = useState(false)
  const [processError, setProcessError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<LocalAttachment | null>(null)
  const [viewer, setViewer] = useState<LocalAttachment | null>(null)

  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  useEffect(
    () => () => {
      const current = draftRef.current
      if (current?.type === 'image') {
        current.prepared.dispose()
      }
    },
    [],
  )

  useEffect(() => {
    if (!open) {
      setViewer(null)
    }
  }, [open])

  const attachments = useMemo(() => {
    const all = attachmentsQuery.data ?? []
    return all
      .filter(
        (attachment) =>
          attachment.entity_type === entityType &&
          attachment.entity_id === entityId,
      )
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  }, [attachmentsQuery.data, entityType, entityId])

  const imageDraft = draft?.type === 'image' ? draft : null
  const chosen = imageDraft ? selectedImage(imageDraft) : null
  const previewBlob = imageDraft
    ? chosen?.image.blob ?? null
    : draft?.type === 'pdf'
      ? draft.blob
      : null
  const previewUrl = useMemo(() => {
    if (!previewBlob || !imageDraft) {
      return null
    }
    return URL.createObjectURL(previewBlob)
  }, [previewBlob, imageDraft])

  useEffect(
    () => () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    },
    [previewUrl],
  )

  const discardDraft = () => {
    if (draft?.type === 'image') {
      draft.prepared.dispose()
    }
    setDraft(null)
    setCaption('')
    setProcessError('')
  }

  const close = () => {
    discardDraft()
    setViewer(null)
    onClose()
  }

  const chooseFile = async (file: File | null) => {
    if (!file) {
      return
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setProcessError('This file is larger than the 20 MB limit.')
      return
    }
    discardDraft()
    setCaption('')
    setKind(defaultKind)
    setProcessing(true)
    let prepared: PreparedImage | null = null
    try {
      const type = await sniffFileType(file)
      if (type === 'pdf') {
        setDraft({
          type: 'pdf',
          filename: file.name,
          blob: file,
          sha256: await sha256Hex(file),
        })
      } else if (type) {
        prepared = await prepareImage(file)
        const [optimized, thumbnail] = await Promise.all([
          renderOptimized(prepared),
          renderThumbnail(prepared),
        ])
        setDraft({
          type: 'image',
          filename: file.name,
          prepared,
          optimized,
          optimizedSha256: await sha256Hex(optimized.blob),
          fullHd: null,
          fullHdSha256: null,
          thumbnail,
          mode: 'optimized',
        })
        prepared = null
      } else {
        setProcessError(
          'Only JPEG, PNG, WebP, HEIC, or PDF files can be attached.',
        )
      }
    } catch (error) {
      prepared?.dispose()
      setProcessError(errorMessage(error))
    } finally {
      setProcessing(false)
    }
  }

  const keepFullHd = async () => {
    if (!imageDraft) {
      return
    }
    setFullHdBusy(true)
    setProcessError('')
    try {
      const fullHd =
        imageDraft.fullHd ?? (await renderFullHd(imageDraft.prepared))
      const fullHdSha256 =
        imageDraft.fullHdSha256 ?? (await sha256Hex(fullHd.blob))
      setDraft({
        ...imageDraft,
        fullHd,
        fullHdSha256,
        mode: 'full',
      })
    } catch (error) {
      setProcessError(errorMessage(error))
    } finally {
      setFullHdBusy(false)
    }
  }

  const save = async () => {
    if (!draft) {
      return
    }
    if (caption.trim().length > MAX_CAPTION_LENGTH) {
      setProcessError(`Caption must be ${MAX_CAPTION_LENGTH} characters or fewer.`)
      return
    }
    setProcessError('')
    try {
      if (draft.type === 'image') {
        const { image, sha256 } = selectedImage(draft)
        await saveAttachment.mutateAsync({
          vehicleId,
          entityType,
          entityId,
          kind,
          filename: draft.filename,
          caption: caption.trim() || null,
          mimeType: image.mimeType,
          blob: image.blob,
          sha256,
          width: image.width,
          height: image.height,
          thumbnail: draft.thumbnail,
        })
        draft.prepared.dispose()
      } else {
        await saveAttachment.mutateAsync({
          vehicleId,
          entityType,
          entityId,
          kind,
          filename: draft.filename,
          caption: caption.trim() || null,
          mimeType: 'application/pdf',
          blob: draft.blob,
          sha256: draft.sha256,
          width: null,
          height: null,
          thumbnail: null,
        })
      }
      setDraft(null)
      setCaption('')
    } catch (error) {
      setProcessError(errorMessage(error))
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) {
      return
    }
    try {
      await deleteAttachment.mutateAsync(deleteTarget.id)
      if (viewer?.id === deleteTarget.id) {
        setViewer(null)
      }
      setDeleteTarget(null)
    } catch {
      // The list keeps the row; the error remains actionable via retry.
    }
  }

  return (
    <>
      <Modal open={open} onClose={close} title={`Files · ${entityLabel}`}>
        <p className="muted attachment-note">
          {isLocalWorkspace()
            ? 'Stored on this device only. Include them in a backup from Settings.'
            : 'Stored on this device and synced to your account when online.'}
        </p>

        {!readOnly ? (
          <div className="attachment-add">
            <button
              type="button"
              className="button button--primary button--sm"
              onClick={() => inputRef.current?.click()}
              disabled={processing}
            >
              {processing ? 'Processing…' : 'Add photo or PDF'}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*,application/pdf"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null
                event.target.value = ''
                void chooseFile(file)
              }}
            />
          </div>
        ) : (
          <p className="muted">Archived vehicles are read-only.</p>
        )}

        {processError ? (
          <p className="field__error" role="alert">
            {processError}
          </p>
        ) : null}

        {draft ? (
          <div className="attachment-draft">
            <div className="attachment-draft__preview">
              {previewUrl ? (
                <img src={previewUrl} alt="Attachment preview" />
              ) : (
                <span className="attachment-file-icon" aria-hidden="true">
                  PDF
                </span>
              )}
            </div>
            <div className="attachment-draft__form">
              <p className="attachment-draft__name">{draft.filename}</p>
              <p className="muted">
                {draft.type === 'image' && imageDraft && chosen
                  ? `${chosen.image.width} × ${chosen.image.height} · ${formatBytes(chosen.image.blob.size)}${
                      imageDraft.mode === 'full' ? ' · Full HD' : ''
                    }`
                  : `${formatBytes(draft.type === 'pdf' ? draft.blob.size : 0)} · PDF`}
              </p>

              <label className="field">
                <span>Caption (optional)</span>
                <input
                  value={caption}
                  maxLength={MAX_CAPTION_LENGTH}
                  placeholder="e.g. Shell receipt, 12 Dec"
                  onChange={(event) => setCaption(event.target.value)}
                />
              </label>

              <label className="field">
                <span>Type</span>
                <select
                  value={kind}
                  onChange={(event) =>
                    setKind(event.target.value as AttachmentKind)
                  }
                >
                  {ATTACHMENT_KINDS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              {draft.type === 'image' && imageDraft ? (
                imageDraft.mode === 'full' ? (
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() =>
                      setDraft({ ...imageDraft, mode: 'optimized' })
                    }
                  >
                    Use optimised ({OPTIMIZED_MAX_EDGE}px)
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() => void keepFullHd()}
                    disabled={fullHdBusy}
                  >
                    {fullHdBusy
                      ? 'Preparing Full HD…'
                      : `Preview blurry? Keep Full HD (${FULL_HD_MAX_EDGE}px)`}
                  </button>
                )
              ) : null}

              <div className="form-actions">
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  onClick={discardDraft}
                  disabled={saveAttachment.isPending}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="button button--primary button--sm"
                  onClick={() => void save()}
                  disabled={saveAttachment.isPending}
                >
                  {saveAttachment.isPending ? 'Saving…' : 'Save attachment'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {attachments.length === 0 ? (
          <p className="muted">No files yet.</p>
        ) : (
          <ul className="attachment-list" aria-label="Attached files">
            {attachments.map((attachment) => (
              <li className="attachment-row" key={attachment.id}>
                <button
                  type="button"
                  className="attachment-row__open"
                  onClick={() => setViewer(attachment)}
                >
                  <AttachmentThumbnail attachment={attachment} />
                  <span className="attachment-row__text">
                    <span className="attachment-row__title">
                      {attachment.caption ?? attachment.filename}
                    </span>
                    <span className="muted">
                      {attachment.kind} · {formatBytes(attachment.size_bytes)} ·{' '}
                      {formatDateShort(attachment.created_at)}
                      {attachmentStatusLabel(attachment)
                        ? ` · ${attachmentStatusLabel(attachment)}`
                        : ''}
                    </span>
                  </span>
                </button>
                {!readOnly ? (
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() => setDeleteTarget(attachment)}
                  >
                    Delete
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <AttachmentViewer attachment={viewer} onClose={() => setViewer(null)} />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this attachment?"
        message="The file will be removed from this device. It cannot be undone."
        confirmLabel="Delete"
        destructive
        busy={deleteAttachment.isPending}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  )
}
