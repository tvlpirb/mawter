import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'

import { SyncStatus } from '../src/components/SyncStatus'
import {
  resetSyncStatus,
  updateSyncStatus,
} from '../src/data/sync-status'
import { clearWorkspaceMode } from '../src/local/workspace'

function renderStatus() {
  return render(
    <MemoryRouter>
      <SyncStatus />
    </MemoryRouter>,
  )
}

function NavigationHarness() {
  const navigate = useNavigate()
  return (
    <>
      <button type="button" onClick={() => navigate('/vehicles')}>
        Go elsewhere
      </button>
      <SyncStatus />
    </>
  )
}

beforeEach(() => {
  localStorage.clear()
  clearWorkspaceMode()
  resetSyncStatus()
  window.dispatchEvent(new Event('online'))
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  resetSyncStatus()
  clearWorkspaceMode()
  localStorage.clear()
})

describe('SyncStatus', () => {
  it('shows the synced confirmation briefly, then hides it', () => {
    updateSyncStatus({
      state: 'synced',
      ready: true,
      lastSyncedAt: new Date().toISOString(),
    })
    renderStatus()

    expect(screen.getByText('Synced')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.queryByText('Synced')).not.toBeInTheDocument()
  })

  it('ends the synced confirmation when the screen changes', () => {
    updateSyncStatus({
      state: 'synced',
      ready: true,
      lastSyncedAt: new Date().toISOString(),
    })
    render(
      <MemoryRouter initialEntries={['/']}>
        <NavigationHarness />
      </MemoryRouter>,
    )

    expect(screen.getByText('Synced')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Go elsewhere' }))
    expect(screen.queryByText('Synced')).not.toBeInTheDocument()
  })

  it('keeps pending work visible instead of treating it as a notification', () => {
    updateSyncStatus({ state: 'pending', ready: true, pending: 2 })
    renderStatus()

    expect(screen.getByText('2 changes pending')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(screen.getByText('2 changes pending')).toBeInTheDocument()
  })

  it('shows the confirmation again after a later sync completes', () => {
    updateSyncStatus({
      state: 'synced',
      ready: true,
      lastSyncedAt: new Date(Date.now() - 60_000).toISOString(),
    })
    renderStatus()
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.queryByText('Synced')).not.toBeInTheDocument()

    act(() => {
      updateSyncStatus({ lastSyncedAt: new Date().toISOString() })
    })
    expect(screen.getByText('Synced')).toBeInTheDocument()
  })
})
