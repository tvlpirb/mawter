import { useEffect, useState } from 'react'

import type { LocalAttachment } from '../local/types'

/** A small local preview; PDFs use a file-type tile instead of a render. */
export function AttachmentThumbnail({
  attachment,
}: {
  attachment: LocalAttachment
}) {
  const [url, setUrl] = useState<string | null>(null)
  const { thumbnail_data: data, thumbnail_type: type } = attachment

  useEffect(() => {
    if (!data) {
      setUrl(null)
      return
    }
    const blob = new Blob([data], { type: type ?? 'image/webp' })
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [data, type])

  if (!data) {
    return (
      <span className="attachment-file-icon" aria-hidden="true">
        PDF
      </span>
    )
  }
  return url ? (
    <img className="attachment-thumb" src={url} alt="" />
  ) : (
    <span
      className="attachment-thumb attachment-thumb--empty"
      aria-hidden="true"
    />
  )
}
