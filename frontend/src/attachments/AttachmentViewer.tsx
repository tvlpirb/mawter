import { useEffect, useState } from 'react'

import { Modal } from '../components/Modal'
import { formatDateShort } from '../dates'
import { getAttachmentFile } from '../data/attachments'
import type { LocalAttachment } from '../local/types'
import { PdfViewer } from './PdfViewer'
import { formatBytes } from './storage'

type Props = {
  attachment: LocalAttachment | null
  onClose: () => void
}

export function AttachmentViewer({ attachment, onClose }: Props) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    setBlob(null)
    setUrl(null)
    setError('')
    setZoom(1)
    if (!attachment) {
      return
    }
    let cancelled = false
    let objectUrl: string | null = null
    setLoading(true)
    void getAttachmentFile(attachment.sha256)
      .then((file) => {
        if (cancelled || !file) {
          if (!cancelled) {
            setError('This attachment is missing from this device.')
          }
          return
        }
        objectUrl = URL.createObjectURL(file)
        setBlob(file)
        setUrl(objectUrl)
      })
      .catch(() => {
        if (!cancelled) {
          setError('This attachment could not be opened.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [attachment])

  if (!attachment) {
    return null
  }

  const title = attachment.caption ?? attachment.filename
  const image = attachment.mime_type.startsWith('image/')

  return (
    <Modal open onClose={onClose} title={title} wide>
      <div className="attachment-viewer">
        <p className="muted attachment-viewer__meta">
          {attachment.kind} · {formatBytes(attachment.size_bytes)} ·{' '}
          {formatDateShort(attachment.created_at)}
        </p>

        {error ? (
          <p className="field__error" role="alert">
            {error}
          </p>
        ) : loading ? (
          <p className="muted">Opening attachment…</p>
        ) : image && url ? (
          <>
            <div className="attachment-viewer__zoom">
              <button
                type="button"
                className="button button--ghost button--sm"
                onClick={() => setZoom((current) => Math.max(1, current - 0.5))}
                disabled={zoom <= 1}
              >
                Zoom out
              </button>
              <span className="muted">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                className="button button--ghost button--sm"
                onClick={() => setZoom((current) => Math.min(3, current + 0.5))}
                disabled={zoom >= 3}
              >
                Zoom in
              </button>
            </div>
            <div className="attachment-viewer__image-wrap">
              <img
                className="attachment-viewer__image"
                src={url}
                alt={title}
                style={
                  zoom > 1
                    ? {
                        width: `${zoom * 100}%`,
                        maxWidth: 'none',
                        maxHeight: 'none',
                      }
                    : undefined
                }
              />
            </div>
          </>
        ) : blob ? (
          <PdfViewer blob={blob} />
        ) : null}

        <div className="attachment-viewer__actions">
          {url ? (
            <a
              className="button button--ghost button--sm"
              href={url}
              download={attachment.filename}
            >
              Download
            </a>
          ) : null}
          <button
            type="button"
            className="button button--primary button--sm"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  )
}
