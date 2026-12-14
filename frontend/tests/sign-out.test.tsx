import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { clear, get, set } from 'idb-keyval'

import { setCurrentUserId } from '../src/auth/session'
import { SignOutDialog } from '../src/components/SignOutDialog'
import { mirrorVehicle } from '../src/data/repository'
import {
  accountDatabaseName,
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import { clearWorkspaceMode, saveWorkspaceMode } from '../src/local/workspace'
import type { Vehicle } from '../src/api/vehicles'
import { applySignOutChoice } from '../src/workspace/sign-out'

const vehicle: Vehicle = {
  id: 'v1',
  name: 'Daily',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: null,
  starting_odometer_km: null,
  notes: null,
  archived_at: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
}

beforeEach(async () => {
  await deleteAllLocalDatabases()
  await clear()
  saveWorkspaceMode('account')
})

afterEach(async () => {
  cleanup()
  clearWorkspaceMode()
  setCurrentUserId(null)
  await clear()
  await deleteAllLocalDatabases()
})

describe('sign-out dialog', () => {
  it('offers keep, delete, and cancel', () => {
    const onKeep = vi.fn()
    const onDelete = vi.fn()
    const onCancel = vi.fn()

    render(
      <SignOutDialog
        open
        onKeep={onKeep}
        onDelete={onDelete}
        onCancel={onCancel}
      />,
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent(/local workspace/i)
    fireEvent.click(screen.getByRole('button', { name: 'Keep local data' }))
    expect(onKeep).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Delete local data' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})

describe('sign-out choice', () => {
  it('keeps the account local database and persisted cache', async () => {
    setCurrentUserId('keep-user')
    await mirrorVehicle(vehicle)
    await set('odojournal.queryCache.keep-user', 'cached')

    await applySignOutChoice('keep', 'keep-user')

    expect(await get('odojournal.queryCache.keep-user')).toBe('cached')
    const db = await openLocalDatabase(accountDatabaseName('keep-user'))
    expect(await db.count('vehicles')).toBe(1)
  })

  it('deletes the account local database and persisted cache', async () => {
    setCurrentUserId('delete-user')
    await mirrorVehicle(vehicle)
    await set('odojournal.queryCache.delete-user', 'cached')

    await applySignOutChoice('delete', 'delete-user')

    expect(await get('odojournal.queryCache.delete-user')).toBeUndefined()
    const db = await openLocalDatabase(accountDatabaseName('delete-user'))
    expect(await db.count('vehicles')).toBe(0)
  })
})
