import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

import { setCurrentUserId } from '../src/auth/session'
import { CurrencyProvider } from '../src/CurrencyProvider'
import { queryClient } from '../src/query-client'
import { ConflictPage } from '../src/pages/ConflictPage'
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
import type { LocalVehicle, SyncConflict } from '../src/local/types'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'
import { UnitsProvider } from '../src/UnitsProvider'
import { TestQueryProvider } from './test-utils'

const USER_ID = 'user-1'
const DB_NAME = accountDatabaseName(USER_ID)
const VEHICLE_ID = '11111111-1111-1111-1111-111111111111'
const CONFLICT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const NOW = '2026-12-10T09:00:00Z'

function vehicleSnapshot(
  name: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name,
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    ...overrides,
  }
}

function canonicalVehicle(
  name: string,
  revision = 9,
): Record<string, unknown> {
  return {
    id: VEHICLE_ID,
    ...vehicleSnapshot(name),
    archived_at: null,
    created_at: NOW,
    updated_at: NOW,
    server_revision: revision,
  }
}

function vehicleRow(
  overrides: Partial<LocalVehicle> = {},
): LocalVehicle {
  return {
    ...(vehicleSnapshot('Device car') as unknown as LocalVehicle),
    id: VEHICLE_ID,
    archived_at: null,
    created_at: NOW,
    updated_at: NOW,
    server_revision: 3,
    sync_state: 'conflict',
    ...overrides,
  }
}

function conflict(overrides: Partial<SyncConflict> = {}): SyncConflict {
  return {
    id: CONFLICT_ID,
    entity: 'vehicle',
    entity_id: VEHICLE_ID,
    vehicle_id: VEHICLE_ID,
    action: 'update',
    base_revision: 2,
    server_revision: 3,
    server_deleted: false,
    incoming_deleted: false,
    server_payload: vehicleSnapshot('Server car'),
    incoming_payload: vehicleSnapshot('Device car'),
    status: 'open',
    resolution: null,
    resolved_at: null,
    created_at: NOW,
    ...overrides,
  }
}

function resolutionBody(
  overrides: {
    choice?: 'server' | 'local'
    record?: Record<string, unknown> | null
    deleted?: boolean
    revision?: number
  } = {},
): Record<string, unknown> {
  const choice = overrides.choice ?? 'local'
  return {
    conflict: {
      ...conflict(),
      status: 'resolved',
      resolution: choice,
      resolved_at: NOW,
    },
    record:
      overrides.record === undefined
        ? canonicalVehicle(choice === 'server' ? 'Server car' : 'Device car')
        : overrides.record,
    deleted: overrides.deleted ?? false,
    revision: overrides.revision ?? 9,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubResolve(body: unknown, status = 200) {
  const fetchMock = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      jsonResponse(body, status),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function SyncProbe() {
  const location = useLocation()
  const notice = (location.state as { syncNotice?: string } | null)?.syncNotice
  return (
    <div>
      <h1>Sync screen</h1>
      {notice ? <p>{notice}</p> : null}
    </div>
  )
}

function renderPage() {
  return render(
    <TestQueryProvider>
      <UnitsProvider>
        <CurrencyProvider>
          <MemoryRouter
            initialEntries={[`/sync/conflicts/${CONFLICT_ID}`]}
          >
            <Routes>
              <Route
                path="/sync/conflicts/:conflictId"
                element={<ConflictPage />}
              />
              <Route path="/sync" element={<SyncProbe />} />
            </Routes>
          </MemoryRouter>
        </CurrencyProvider>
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

  const db = await openLocalDatabase(DB_NAME)
  await db.put('vehicles', vehicleRow())
  await db.put('conflicts', conflict())
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  cleanup()
  window.dispatchEvent(new Event('online'))
  clearWorkspaceMode()
  setCurrentUserId(null)
  resetSyncReadyCache()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('ConflictPage', () => {
  it('renders both versions and highlights changed fields', async () => {
    stubResolve({})
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Edit Vehicle' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Server version' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'This device' }),
    ).toBeInTheDocument()

    const nameRow = screen.getByRole('row', { name: /Name/ })
    expect(nameRow).toHaveClass('conflict-diff__row--changed')
    expect(within(nameRow).getByText('Changed')).toBeInTheDocument()
    expect(within(nameRow).getByText('Server car')).toBeInTheDocument()
    expect(within(nameRow).getByText('Device car')).toBeInTheDocument()

    const makeRow = screen.getByRole('row', { name: /Make/ })
    expect(makeRow).not.toHaveClass('conflict-diff__row--changed')
    expect(within(makeRow).queryByText('Changed')).toBeNull()
  })

  it("keeps this device's version, applies the record, and resumes sync", async () => {
    const fetchMock = stubResolve(resolutionBody({ choice: 'local' }))
    const invalidate = vi
      .spyOn(queryClient, 'invalidateQueries')
      .mockResolvedValue(undefined)
    renderPage()

    await screen.findByRole('heading', { name: 'Edit Vehicle' })
    fireEvent.click(
      screen.getByRole('button', { name: "Keep this device's version" }),
    )
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText("Keep this device's version?"),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        /hidden and retained on the server for 30 days/i,
      ),
    ).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Keep this device' }),
    )

    expect(await screen.findByText('Sync screen')).toBeInTheDocument()
    expect(
      screen.getByText("Kept this device's version."),
    ).toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [input, init] = fetchMock.mock.calls[0]
    expect(String(input)).toContain(
      `/api/v1/sync/conflicts/${CONFLICT_ID}/resolve`,
    )
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ choice: 'local' })

    const db = await openLocalDatabase(DB_NAME)
    expect(await db.get('vehicles', VEHICLE_ID)).toMatchObject({
      name: 'Device car',
      sync_state: 'synced',
      server_revision: 9,
    })
    expect(await db.get('conflicts', CONFLICT_ID)).toMatchObject({
      status: 'resolved',
      resolution: 'local',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vehicles'] })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['fill-ups', 'list', VEHICLE_ID],
    })
  })

  it('keeps the server version and the server record', async () => {
    stubResolve(resolutionBody({ choice: 'server' }))
    renderPage()

    await screen.findByRole('heading', { name: 'Edit Vehicle' })
    fireEvent.click(
      screen.getByRole('button', { name: 'Keep server version' }),
    )
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText('Keep the server version?'),
    ).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Keep server' }),
    )

    expect(await screen.findByText('Sync screen')).toBeInTheDocument()
    expect(screen.getByText('Kept the server version.')).toBeInTheDocument()

    const db = await openLocalDatabase(DB_NAME)
    expect(await db.get('vehicles', VEHICLE_ID)).toMatchObject({
      name: 'Server car',
      sync_state: 'synced',
      server_revision: 9,
    })
    expect(await db.get('conflicts', CONFLICT_ID)).toMatchObject({
      status: 'resolved',
      resolution: 'server',
    })
  })

  it('shows a deleted side as a whole-column state', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.put(
      'conflicts',
      conflict({
        incoming_deleted: true,
        incoming_payload: null,
        server_payload: vehicleSnapshot('Server car'),
      }),
    )
    stubResolve({})
    renderPage()

    await screen.findByRole('heading', { name: 'Edit Vehicle' })
    const localSide = screen.getByRole('region', { name: 'This device' })
    expect(within(localSide).getByText('Deleted')).toBeInTheDocument()
    expect(within(localSide).queryByText('Device car')).toBeNull()
    const serverSide = screen.getByRole('region', { name: 'Server version' })
    expect(within(serverSide).getByText('Server car')).toBeInTheDocument()
    expect(screen.queryByText('Changed')).toBeNull()
  })

  it('shows a 409 current version and does not apply the choice', async () => {
    stubResolve(
      {
        detail: 'The server record changed since this conflict was recorded.',
        record: canonicalVehicle('Newer server', 7),
        deleted: false,
        revision: 7,
      },
      409,
    )
    renderPage()

    await screen.findByRole('heading', { name: 'Edit Vehicle' })
    fireEvent.click(
      screen.getByRole('button', { name: "Keep this device's version" }),
    )
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Keep this device',
      }),
    )

    expect(
      await screen.findByText(
        'The server record changed since this conflict was recorded.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Current server version:/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Newer server/)).toBeInTheDocument()

    const db = await openLocalDatabase(DB_NAME)
    expect(await db.get('vehicles', VEHICLE_ID)).toMatchObject({
      name: 'Device car',
      sync_state: 'conflict',
    })
    expect(await db.get('conflicts', CONFLICT_ID)).toMatchObject({
      status: 'open',
      resolution: null,
    })
  })

  it('disables the choice while offline', async () => {
    window.dispatchEvent(new Event('offline'))
    const fetchMock = stubResolve({})
    renderPage()

    await screen.findByRole('heading', { name: 'Edit Vehicle' })
    expect(
      screen.getByText('You are offline. Reconnect to resolve this conflict.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Keep server version' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: "Keep this device's version" }),
    ).toBeDisabled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows a gone state when the mirror no longer has the conflict', async () => {
    const db = await openLocalDatabase(DB_NAME)
    await db.delete('conflicts', CONFLICT_ID)
    stubResolve({})
    renderPage()

    expect(
      await screen.findByText('This conflict is no longer here'),
    ).toBeInTheDocument()
  })

  it('shows a local-only empty state', async () => {
    saveWorkspaceMode('local')
    stubResolve({})
    renderPage()

    expect(
      await screen.findByText('No conflicts in this workspace'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Compare versions')).toBeNull()
  })
})
