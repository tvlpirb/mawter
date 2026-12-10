import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

import App from '../src/App'
import { completeOnboarding } from '../src/onboarding/state'
import { deleteAllLocalDatabases } from '../src/local/db'
import {
  WORKSPACE_LINK_KEY,
  WORKSPACE_STORAGE_KEY,
} from '../src/local/workspace'

vi.mock('@clerk/react', () => ({
  ClerkProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  SignIn: () => <div>Mock sign in</div>,
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: false,
    userId: null,
    getToken: async () => null,
    signOut: async () => {},
  }),
  useUser: () => ({ isLoaded: true, isSignedIn: false, user: null }),
}))

vi.mock('../src/components/LinkWorkspaceGate', () => ({
  LinkWorkspaceGate: ({
    onCancel,
    onLinked,
  }: {
    onCancel: () => void
    onLinked: () => void
  }) => (
    <div>
      <p>Mock link gate</p>
      <button type="button" onClick={onCancel}>
        cancel-link
      </button>
      <button type="button" onClick={onLinked}>
        finish-link
      </button>
    </div>
  ),
}))

beforeEach(async () => {
  localStorage.clear()
  await deleteAllLocalDatabases()
  localStorage.setItem(WORKSPACE_STORAGE_KEY, 'local')
  localStorage.setItem(WORKSPACE_LINK_KEY, '1')
  completeOnboarding()
})

afterEach(async () => {
  cleanup()
  localStorage.clear()
  await deleteAllLocalDatabases()
})

describe('App link branch', () => {
  it('explains that sign-in is unavailable without a Clerk key', async () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { name: 'Sign-in isn’t available' }),
    ).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Back to local workspace' }),
    )

    expect(
      (await screen.findAllByText('No vehicles yet')).length,
    ).toBeGreaterThan(0)
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe('local')
    expect(localStorage.getItem(WORKSPACE_LINK_KEY)).toBeNull()
  })

  it('returns to the local workspace when the link flow is cancelled', async () => {
    render(<App clerkKey="pk_test_link" />)

    expect(screen.getByText('Mock link gate')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'cancel-link' }))

    expect(
      (await screen.findAllByText('No vehicles yet')).length,
    ).toBeGreaterThan(0)
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe('local')
    expect(localStorage.getItem(WORKSPACE_LINK_KEY)).toBeNull()
  })

  it('switches to account mode after a completed link', async () => {
    render(<App clerkKey="pk_test_link" />)

    fireEvent.click(screen.getByRole('button', { name: 'finish-link' }))

    expect(await screen.findByText('Mock sign in')).toBeInTheDocument()
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe('account')
    expect(localStorage.getItem(WORKSPACE_LINK_KEY)).toBeNull()
  })
})
