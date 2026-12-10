import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { setCurrentUserId } from '../src/auth/session'
import { SyncReviewBanner } from '../src/components/SyncReviewBanner'
import {
  accountDatabaseName,
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  resetSyncReadyCache,
  SYNC_READY_KEY,
  writeSyncMeta,
} from '../src/local/sync-meta'
import type { SyncConflict } from '../src/local/types'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { enqueueOp, setOutboxStatus } from '../src/offline/queue'

const USER_ID = 'user-1'
const DB_NAME = accountDatabaseName(USER_ID)
const VEHICLE_A = '11111111-1111-1111-1111-111111111111'
const VEHICLE_B = '22222222-2222-2222-2222-222222222222'
const FILL_UP_A = '33333333-3333-3333-3333-333333333333'
const NOW = '2026-12-10T09:00:00Z'

function conflict(id: string, vehicleId: string): SyncConflict {
  return {
    id,
    entity: 'vehicle',
    entity_id: vehicleId,
    vehicle_id: vehicleId,
    action: 'update',
    base_revision: 1,
    server_revision: 2,
    server_deleted: false,
    incoming_deleted: false,
    server_payload: {},
    incoming_payload: {},
    status: 'open',
    resolution: null,
    resolved_at: null,
    created_at: NOW,
  }
}

async function seedQuarantinedFillUp(): Promise<void> {
  const db = await openLocalDatabase(DB_NAME)
  await db.put('fill_ups', {
    id: FILL_UP_A,
    vehicle_id: VEHICLE_A,
    filled_at: '2026-12-01T10:00:00',
    odometer_km: 1200,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: NOW,
    updated_at: NOW,
    server_revision: 3,
    quarantined_at: NOW,
    quarantine_reason: 'Out of order',
    sync_state: 'quarantined',
  })
}

async function seedFailedOperation(): Promise<void> {
  await enqueueOp(
    {
      id: 'op-failed',
      kind: 'update-vehicle',
      vehicleId: VEHICLE_A,
      body: { name: 'Blocked' },
    },
    { databaseName: DB_NAME, baseRevision: 2 },
  )
  await setOutboxStatus(
    'op-failed',
    'failed',
    { attempts: 1, last_error: 'access_revoked' },
    DB_NAME,
  )
}

function renderBanner(vehicleId?: string) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <SyncReviewBanner vehicleId={vehicleId} />
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  await deleteAllLocalDatabases()
  resetSyncReadyCache()
  localStorage.clear()
  saveWorkspaceMode('account')
  setCurrentUserId(USER_ID)
  await writeSyncMeta(SYNC_READY_KEY, true, DB_NAME)
})

afterEach(async () => {
  vi.unstubAllGlobals()
  cleanup()
  clearWorkspaceMode()
  setCurrentUserId(null)
  resetSyncReadyCache()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('SyncReviewBanner', () => {
  it('shows the global review count and links to /sync', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('conflicts', conflict('conflict-a', VEHICLE_A))
    await seedQuarantinedFillUp()
    await seedFailedOperation()

    renderBanner()

    const link = await screen.findByRole('link', {
      name: /3 records need review/,
    })
    expect(link).toHaveAttribute('href', '/sync')
    expect(screen.getByText('3 records need review')).toBeInTheDocument()
    expect(screen.getByText('Open Sync')).toBeInTheDocument()
  })

  it('filters counts by vehicle so unrelated records do not trigger it', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put('conflicts', conflict('conflict-b', VEHICLE_B))

    render(
      <MemoryRouter initialEntries={['/']}>
        <SyncReviewBanner vehicleId={VEHICLE_A} />
        <SyncReviewBanner vehicleId={VEHICLE_B} />
      </MemoryRouter>,
    )

    expect(
      await screen.findByRole('link', { name: /1 record needs review/ }),
    ).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('renders nothing at zero and reloads after a queued change', async () => {
    renderBanner(VEHICLE_A)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(screen.queryByRole('link')).toBeNull()

    await seedFailedOperation()

    expect(
      await screen.findByRole('link', { name: /1 record needs review/ }),
    ).toBeInTheDocument()
  })
})
