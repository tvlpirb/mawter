import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { sha256Hex } from '../src/attachments/hash'
import { createVehicle } from '../src/data/repository'
import { saveAttachment } from '../src/data/attachments'
import {
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { RecordsPage } from '../src/pages/RecordsPage'
import { TestQueryProvider } from './test-utils'

const originalCreateObjectUrl = URL.createObjectURL

async function seed() {
  const vehicle = await createVehicle({
    id: 'v1',
    name: 'Civic',
    make: 'Honda',
    model: 'Civic',
    year: 2021,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
  })
  const blob = new Blob(['%PDF-1.7 receipt'], { type: 'application/pdf' })
  await saveAttachment({
    vehicleId: vehicle.id,
    entityType: 'vehicle',
    entityId: vehicle.id,
    kind: 'document',
    filename: 'registration.pdf',
    caption: 'Registration',
    mimeType: 'application/pdf',
    blob,
    sha256: await sha256Hex(blob),
    width: null,
    height: null,
    thumbnail: null,
  })
  return vehicle
}

function renderPage() {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={['/records']}>
        <RecordsPage />
      </MemoryRouter>
    </TestQueryProvider>,
  )
}

beforeEach(async () => {
  localStorage.clear()
  saveWorkspaceMode('local')
  await deleteAllLocalDatabases()
  URL.createObjectURL = vi.fn(() => 'blob:test') as typeof URL.createObjectURL
  await seed()
})

afterEach(async () => {
  cleanup()
  URL.createObjectURL = originalCreateObjectUrl
  clearWorkspaceMode()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('RecordsPage', () => {
  it('lists every attachment with its vehicle and record', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'All records' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Registration')).toBeInTheDocument()
    expect(
      screen.getByText(/Civic · Vehicle · document/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Open record' }),
    ).toHaveAttribute('href', '/vehicles/v1?log=fuel')
  })

  it('filters by search and shows the empty state', async () => {
    renderPage()
    await screen.findByText('Registration')

    fireEvent.change(screen.getByLabelText('Search'), {
      target: { value: 'nothing matches' },
    })
    expect(await screen.findByText('No records yet')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Search'), {
      target: { value: 'registration' },
    })
    expect(await screen.findByText('Registration')).toBeInTheDocument()
  })

  it('deletes an attachment after confirmation', async () => {
    renderPage()
    await screen.findByText('Registration')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('No records yet')).toBeInTheDocument()
    await waitFor(async () => {
      const db = await openLocalDatabase()
      expect(await db.count('attachments')).toBe(0)
      expect(await db.count('attachment_files')).toBe(0)
    })
  })
})
