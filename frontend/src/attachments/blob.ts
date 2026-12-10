/**
 * Read a Blob's bytes. Uses the modern API when present and falls back to
 * FileReader for older WebViews and test environments whose IndexedDB clone
 * does not preserve Blob methods.
 */
export async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer())
  }
  if (typeof FileReader === 'undefined') {
    throw new Error('This browser cannot read attachment bytes.')
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result))
      } else {
        reject(new Error('This browser cannot read attachment bytes.'))
      }
    }
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'))
    reader.readAsArrayBuffer(blob)
  })
}
