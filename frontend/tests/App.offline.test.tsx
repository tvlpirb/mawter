import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

import App from '../src/App'
import { completeOnboarding } from '../src/onboarding/state'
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

vi.mock('@clerk/react', () => ({
  ClerkProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  SignIn: () => <div>Mock sign in</div>,
  useAuth: () => ({
    isLoaded: false,
    isSignedIn: false,
    userId: null,
    getToken: async () => null,
    signOut: async () => {},
  }),
  useUser: () => ({ isLoaded: false, isSignedIn: false, user: null }),
}))

const USER_ID = 'user-offline'

beforeEach(async () => {
  localStorage.clear()
  await deleteAllLocalDatabases()
  resetSyncReadyCache()
  localStorage.setItem('odojournal.workspace', 'account')
  localStorage.setItem(
    'odojournal.account.v1',
    JSON.stringify({
      id: USER_ID,
      name: 'Offline driver',
      email: 'offline@example.com',
    }),
  )
  completeOnboarding()
  const db = await openLocalDatabase(accountDatabaseName(USER_ID))
  await db.put('vehicles', {
    id: 'offline-vehicle',
    name: 'Offline car',
    make: 'Toyota',
    model: 'Corolla',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    sync_state: 'synced',
  })
  await writeSyncMeta(SYNC_READY_KEY, true, accountDatabaseName(USER_ID))
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
})

afterEach(async () => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  await deleteAllLocalDatabases()
})

describe('App offline startup', () => {
  it('opens the cached account workspace without waiting for Clerk', async () => {
    render(<App clerkKey="pk_test_offline" />)

    expect(await screen.findByText('Offline car')).toBeInTheDocument()
  })
})
