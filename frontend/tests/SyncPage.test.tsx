import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { setCurrentUserId } from '../src/auth/session'
import { SyncPage } from '../src/pages/SyncPage'
import {
  accountDatabaseName,
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  resetSyncReadyCache,
  SYNC_READY_KEY,
  SYNC_RETENTION_CUTOFF_KEY,
  writeSyncMeta,
} from '../src/local/sync-meta'
import type { LocalFillUp, LocalVehicle } from '../src/local/types'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { enqueueOp, setOutboxStatus } from '../src/offline/queue'
import { TestQueryProvider } from './test-utils'
import { UnitsProvider } from '../src/UnitsProvider'

const USER_ID = 'user-1'
const DB_NAME = accountDatabaseName(USER_ID)
const VEHICLE_ID = '11111111-1111-1111-1111-111111111111'
const FILL_UP_ID = '22222222-2222-2222-2222-222222222222'

function renderPage() {
  return render(
    <TestQueryProvider>
      <UnitsProvider>
        <MemoryRouter initialEntries={['/sync']}>
          <Routes>
            <Route path="/sync" element={<SyncPage />} />
            <Route
              path="/sync/conflicts/:conflictId"
              element={<div>Conflict detail screen</div>}
            />
            <Route path="/settings" element={<div>Settings screen</div>} />
          </Routes>
        </MemoryRouter>
      </UnitsProvider>
    </TestQueryProvider>,
  )
}

beforeEach(async () => {
  await deleteAllLocalDatabases()
  resetSyncReadyCache()
  localStorage.clear()
  saveWorkspaceMode('account')
  setCurrentUserId(USER_ID)
  await writeSyncMeta(SYNC_READY_KEY, true, DB_NAME)

  const now = new Date().toISOString()
  const vehicle: LocalVehicle = {
    id: VEHICLE_ID,
    name: 'Review car',
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: now,
    updated_at: now,
    server_revision: 2,
    sync_state: 'synced',
  }
  const quarantined: LocalFillUp = {
    id: FILL_UP_ID,
    vehicle_id: VEHICLE_ID,
    filled_at: '2026-12-01T10:00:00',
    odometer_km: 1400,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: now,
    updated_at: now,
    server_revision: 3,
    quarantined_at: now,
    quarantine_reason: 'Out of order',
    sync_state: 'quarantined',
  }
  const db = await openLocalDatabase(DB_NAME)
  await db.put('vehicles', vehicle)
  await db.put('fill_ups', quarantined)
  await db.put('conflicts', {
    id: 'conflict-1',
    entity: 'vehicle',
    entity_id: VEHICLE_ID,
    vehicle_id: VEHICLE_ID,
    action: 'update',
    base_revision: 2,
    server_revision: 2,
    server_deleted: false,
    incoming_deleted: false,
    server_payload: {},
    incoming_payload: {},
    status: 'open',
    resolution: null,
    resolved_at: null,
    created_at: now,
  })

  await enqueueOp(
    {
      id: 'op-pending',
      kind: 'update-vehicle',
      vehicleId: VEHICLE_ID,
      body: { name: 'Pending rename' },
    },
    { baseRevision: 2 },
  )
  await enqueueOp(
    {
      id: 'op-failed',
      kind: 'update-fill-up',
      vehicleId: VEHICLE_ID,
      fillUpId: FILL_UP_ID,
      body: { notes: 'Nope' },
    },
    { baseRevision: 3 },
  )
  await setOutboxStatus('op-failed', 'failed', {
    attempts: 1,
    last_error: 'access_revoked',
  })
})

afterEach(async () => {
  cleanup()
  clearWorkspaceMode()
  setCurrentUserId(null)
  resetSyncReadyCache()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('SyncPage', () => {
  it('shows status, pending and failed operations', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Sync & review' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Pending changes')).toBeInTheDocument()
    // The pending operation and the open conflict share the same label.
    expect(screen.getAllByText('Edit Vehicle').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Failed changes')).toBeInTheDocument()
    expect(screen.getByText(/Edit Fill-up — access_revoked/)).toBeInTheDocument()
    expect(screen.queryByText(/Recently resolved/)).toBeNull()
  })

  it('shows conflict and quarantine counts', async () => {
    renderPage()

    expect(
      await screen.findByText('Conflicts (1)'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Quarantined fill-ups (1)'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Out of order/)).toBeInTheDocument()
    expect(screen.getAllByText(/Review car/).length).toBeGreaterThan(0)
  })

  it('discards a queued operation', async () => {
    renderPage()

    const discardButtons = await screen.findAllByRole('button', {
      name: 'Discard',
    })
    expect(discardButtons).toHaveLength(2)
    fireEvent.click(discardButtons[1])

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Discard' })).toHaveLength(1)
    })
    const db = await openLocalDatabase(DB_NAME)
    expect(await db.count('outbox')).toBe(1)
  })

  it('links each open conflict to its detail screen', async () => {
    renderPage()

    const link = await screen.findByRole('link', { name: /Edit Vehicle/ })
    expect(link).toHaveAttribute('href', '/sync/conflicts/conflict-1')
    fireEvent.click(link)

    expect(await screen.findByText('Conflict detail screen')).toBeInTheDocument()
  })

  it('shows resolved history inside the retention window only', async () => {
    const now = Date.now()
    const day = 24 * 60 * 60 * 1000
    await writeSyncMeta(
      SYNC_RETENTION_CUTOFF_KEY,
      new Date(now - 5 * day).toISOString(),
      DB_NAME,
    )
    const db = await openLocalDatabase(DB_NAME)
    await db.put('conflicts', {
      id: 'resolved-recent',
      entity: 'fill_up',
      entity_id: FILL_UP_ID,
      vehicle_id: VEHICLE_ID,
      action: 'update',
      base_revision: 3,
      server_revision: 4,
      server_deleted: false,
      incoming_deleted: false,
      server_payload: null,
      incoming_payload: null,
      status: 'resolved',
      resolution: 'local',
      resolved_at: new Date(now - 60 * 60 * 1000).toISOString(),
      created_at: new Date(now).toISOString(),
    })
    await db.put('conflicts', {
      id: 'resolved-expired',
      entity: 'vehicle',
      entity_id: VEHICLE_ID,
      vehicle_id: VEHICLE_ID,
      action: 'update',
      base_revision: 1,
      server_revision: 2,
      server_deleted: false,
      incoming_deleted: false,
      server_payload: null,
      incoming_payload: null,
      status: 'resolved',
      resolution: 'server',
      resolved_at: new Date(now - 10 * day).toISOString(),
      created_at: new Date(now).toISOString(),
    })

    renderPage()

    expect(
      await screen.findByText('Recently resolved (1)'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Kept this device/)).toBeInTheDocument()
    expect(screen.queryByText(/Kept server/)).toBeNull()
    await waitFor(async () => {
      expect(await db.get('conflicts', 'resolved-expired')).toBeUndefined()
    })
  })
})
