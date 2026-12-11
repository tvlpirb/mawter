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

vi.mock('../src/data/repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/data/repository')>()
  return { ...actual, listVehicles: vi.fn() }
})

import { listVehicles } from '../src/data/repository'
import { setCurrentUserId } from '../src/auth/session'
import { Walkthrough } from '../src/components/Walkthrough'
import { WALKTHROUGH_STORAGE_KEY } from '../src/walkthrough/state'
import {
  clearDraftSession,
  recordTutorialDraft,
} from '../src/walkthrough/drafts'
import {
  endWalkthrough,
  startWalkthrough,
} from '../src/walkthrough/store'
import {
  clearWorkspaceMode,
  saveWorkspaceMode,
} from '../src/local/workspace'

const USER_ID = 'user-walkthrough-test'
const VEHICLE_ID = '11111111-1111-1111-1111-111111111111'
const FILL_UP_ID = '22222222-2222-2222-2222-222222222222'

const VEHICLES = [
  {
    id: VEHICLE_ID,
    name: 'Tour car',
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    license_plate: null,
    starting_odometer_km: 1000,
    notes: null,
    archived_at: null,
    created_at: '2026-12-11T09:00:00Z',
    updated_at: '2026-12-11T09:00:00Z',
    server_revision: 1,
    sync_state: 'synced' as const,
  },
]

function renderWalkthrough() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <div data-walkthrough="home-overview">Home overview</div>
      <div data-walkthrough="home-add">Add</div>
      <Walkthrough />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  clearDraftSession()
  endWalkthrough()
  saveWorkspaceMode('account')
  setCurrentUserId(USER_ID)
  vi.mocked(listVehicles).mockResolvedValue(VEHICLES as never)
})

afterEach(() => {
  cleanup()
  endWalkthrough()
  clearDraftSession()
  clearWorkspaceMode()
  setCurrentUserId(null)
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(listVehicles).mockReset()
})

describe('Walkthrough', () => {
  it('starts after a pending first run and advances manually', async () => {
    localStorage.setItem(WALKTHROUGH_STORAGE_KEY, 'pending')
    renderWalkthrough()

    expect(
      await screen.findByRole('heading', { name: 'Your garage at a glance' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(
      await screen.findByRole('heading', { name: 'Add fuel or a service' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))

    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Add fuel or a service' }),
      ).not.toBeInTheDocument()
    })
    expect(localStorage.getItem(WALKTHROUGH_STORAGE_KEY)).toBe('done')
  })

  it('offers to remove or keep drafts before ending', async () => {
    localStorage.setItem(WALKTHROUGH_STORAGE_KEY, 'pending')
    renderWalkthrough()
    await screen.findByRole('heading', { name: 'Your garage at a glance' })

    recordTutorialDraft({
      entity: 'fill_up',
      id: FILL_UP_ID,
      vehicleId: VEHICLE_ID,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))

    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText('Remove tutorial entries?'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText(/1 fill-up/)).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep entries' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(localStorage.getItem(WALKTHROUGH_STORAGE_KEY)).toBe('done')
  })

  it('replays without arming or completing the first-run state', async () => {
    await startWalkthrough({ replay: true, returnTo: '/settings' })
    renderWalkthrough()

    expect(
      await screen.findByRole('heading', { name: 'Your garage at a glance' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))

    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Your garage at a glance' }),
      ).not.toBeInTheDocument()
    })
    expect(localStorage.getItem(WALKTHROUGH_STORAGE_KEY)).toBeNull()
  })
})
