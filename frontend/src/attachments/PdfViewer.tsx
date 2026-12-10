import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

type Props = {
  blob: Blob
}

/**
 * A minimal canvas PDF viewer. Pages render to canvas, so PDF JavaScript,
 * embedded files, annotations, and links are never executed. PDF.js itself
 * is loaded only when a PDF is opened.
 */
export function PdfViewer({ blob }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const renderRef = useRef<RenderTask | null>(null)
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    let loaded: PDFDocumentProxy | null = null
    setLoading(true)
    setError('')
    setDocument(null)
    setPage(1)

    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default
        const data = new Uint8Array(await blob.arrayBuffer())
        loaded = await pdfjs.getDocument({
          data,
          isEvalSupported: false,
        }).promise
        if (cancelled) {
          await loaded.destroy()
          return
        }
        setDocument(loaded)
        setPageCount(loaded.numPages)
        setLoading(false)
      } catch {
        if (!cancelled) {
          setError('This PDF could not be opened.')
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
      renderRef.current?.cancel()
      if (loaded) {
        void loaded.destroy()
      }
    }
  }, [blob])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!document || !canvas) {
      return
    }
    let cancelled = false

    void (async () => {
      try {
        const pdfPage = await document.getPage(page)
        if (cancelled) {
          return
        }
        // Bound the canvas even for malformed or poster-sized pages; a
        // 172800-point page must not allocate a multi-gigapixel bitmap.
        const MAX_CANVAS_EDGE = 2000
        const base = pdfPage.getViewport({ scale: 1 })
        const scale = Math.min(
          1.25,
          MAX_CANVAS_EDGE / Math.max(base.width, base.height),
        )
        const viewport = pdfPage.getViewport({ scale })
        const ratio = Math.min(
          window.devicePixelRatio || 1,
          2,
          MAX_CANVAS_EDGE / Math.max(viewport.width, viewport.height),
        )
        canvas.width = Math.floor(viewport.width * ratio)
        canvas.height = Math.floor(viewport.height * ratio)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        const context = canvas.getContext('2d')
        if (!context) {
          throw new Error('Canvas is unavailable')
        }
        renderRef.current?.cancel()
        const task = pdfPage.render({
          canvasContext: context,
          viewport,
          transform:
            ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
        })
        renderRef.current = task
        await task.promise
      } catch (renderError) {
        const name = (renderError as { name?: string } | null)?.name
        if (!cancelled && name !== 'RenderingCancelledException') {
          setError('This page could not be rendered.')
        }
      }
    })()

    return () => {
      cancelled = true
      renderRef.current?.cancel()
    }
  }, [document, page])

  if (error) {
    return (
      <p className="field__error" role="alert">
        {error}
      </p>
    )
  }

  if (loading) {
    return <p className="muted">Opening PDF…</p>
  }

  return (
    <div className="pdf-viewer">
      <div className="pdf-viewer__controls">
        <button
          type="button"
          className="button button--ghost button--sm"
          disabled={page <= 1}
          onClick={() => setPage((current) => Math.max(1, current - 1))}
        >
          Previous
        </button>
        <span className="muted">
          Page {page} of {pageCount}
        </span>
        <button
          type="button"
          className="button button--ghost button--sm"
          disabled={page >= pageCount}
          onClick={() =>
            setPage((current) => Math.min(pageCount, current + 1))
          }
        >
          Next
        </button>
      </div>
      <div className="pdf-viewer__canvas">
        <canvas ref={canvasRef} aria-label={`PDF page ${page}`} />
      </div>
    </div>
  )
}
