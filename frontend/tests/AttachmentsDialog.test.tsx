import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'

import { AttachmentsDialog } from '../src/attachments/AttachmentsDialog'
import {
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { TestQueryProvider } from './test-utils'

const mocks = vi.hoisted(() => ({
  prepareImage: vi.fn(),
  renderOptimized: vi.fn(),
  renderFullHd: vi.fn(),
  renderThumbnail: vi.fn(),
  sha256Hex: vi.fn(),
}))

vi.mock('../src/attachments/image', () => ({
  prepareImage: mocks.prepareImage,
  renderOptimized: mocks.renderOptimized,
  renderFullHd: mocks.renderFullHd,
  renderThumbnail: mocks.renderThumbnail,
}))

vi.mock('../src/attachments/hash', () => ({
  sha256Hex: mocks.sha256Hex,
}))

const originalCreateObjectUrl = URL.createObjectURL
const originalRevokeObjectUrl = URL.revokeObjectURL

beforeEach(async () => {
  localStorage.clear()
  saveWorkspaceMode('local')
  await deleteAllLocalDatabases()
  mocks.prepareImage.mockResolvedValue({
    source: {},
    width: 1000,
    height: 800,
    dispose: vi.fn(),
  })
  mocks.renderOptimized.mockResolvedValue({
    blob: new Blob(['optimized'], { type: 'image/jpeg' }),
    mimeType: 'image/jpeg',
    width: 1000,
    height: 800,
  })
  mocks.renderFullHd.mockResolvedValue({
    blob: new Blob(['fullhd'], { type: 'image/jpeg' }),
    mimeType: 'image/jpeg',
    width: 1920,
    height: 1536,
  })
  mocks.renderThumbnail.mockResolvedValue(
    new Blob(['thumb'], { type: 'image/webp' }),
  )
  mocks.sha256Hex.mockResolvedValue('hash-1')
  URL.createObjectURL = vi.fn(() => 'blob:test') as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn() as typeof URL.revokeObjectURL
})

afterEach(async () => {
  cleanup()
  URL.createObjectURL = originalCreateObjectUrl
  URL.revokeObjectURL = originalRevokeObjectUrl
  clearWorkspaceMode()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

function renderDialog() {
  return render(
    <TestQueryProvider>
      <AttachmentsDialog
        open
        onClose={() => {}}
        vehicleId="v1"
        entityType="fill_up"
        entityId="f1"
        entityLabel="Fill-up 1"
        defaultKind="receipt"
      />
    </TestQueryProvider>,
  )
}

function chooseFile(file: File) {
  const input = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}

describe('AttachmentsDialog', () => {
  it('previews, keeps full HD, and saves an image with a caption', async () => {
    renderDialog()
    const jpeg = new File(
      [new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer],
      'receipt.jpg',
      { type: 'image/jpeg' },
    )
    chooseFile(jpeg)

    expect(await screen.findByText('receipt.jpg')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Caption/), {
      target: { value: 'Shell receipt' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: /Keep Full HD/ }),
    )
    expect(mocks.renderFullHd).toHaveBeenCalled()
    expect(await screen.findByText(/Full HD/)).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Save attachment' }),
    )

    expect(await screen.findByText('Shell receipt')).toBeInTheDocument()
    const db = await openLocalDatabase()
    const attachments = await db.getAll('attachments')
    expect(attachments).toHaveLength(1)
    expect(attachments[0]).toMatchObject({
      caption: 'Shell receipt',
      kind: 'receipt',
      mime_type: 'image/jpeg',
      sha256: 'hash-1',
      size_bytes: 6,
      thumbnail_type: 'image/webp',
    })
    const files = await db.getAll('attachment_files')
    expect(
      new TextDecoder().decode(new Uint8Array(files[0]!.data)),
    ).toBe('fullhd')
  })

  it('accepts a PDF without an image pipeline', async () => {
    renderDialog()
    const pdf = new File([new TextEncoder().encode('%PDF-1.7 test')], 'invoice.pdf', {
      type: 'application/pdf',
    })
    chooseFile(pdf)

    expect(await screen.findByText('invoice.pdf')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Caption/), {
      target: { value: 'Service invoice' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Save attachment' }),
    )

    await waitFor(async () => {
      const db = await openLocalDatabase()
      expect(await db.count('attachments')).toBe(1)
    })
    const db = await openLocalDatabase()
    const attachments = await db.getAll('attachments')
    expect(attachments[0]).toMatchObject({
      caption: 'Service invoice',
      mime_type: 'application/pdf',
      thumbnail_data: null,
    })
    expect(mocks.prepareImage).not.toHaveBeenCalled()
  })
})
