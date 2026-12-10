/** Trigger a browser download for a blob. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

/** Trigger a browser download for a text file. */
export function downloadTextFile(filename: string, text: string): void {
  downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8;' }), filename)
}
