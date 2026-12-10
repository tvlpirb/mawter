import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { setAuthTokenGetter, getAuthToken } from '../src/auth/token'
import { LinkWorkspaceGate } from '../src/components/LinkWorkspaceGate'

type AuthState = {
  isLoaded: boolean
  isSignedIn: boolean
  userId: string | null
  getToken: () => Promise<string | null>
  signOut: () => Promise<void>
}

const auth = vi.hoisted(() => ({
  current: {
    isLoaded: true,
    isSignedIn: false,
    userId: null,
    getToken: async () => 'token',
    signOut: vi.fn(),
  } as AuthState,
}))

vi.mock('@clerk/react', () => ({
  useAuth: () => auth.current,
  SignIn: () => <div>Mock sign-in</div>,
}))

vi.mock('../src/components/LinkWorkspaceScreen', () => ({
  LinkWorkspaceScreen: ({
    userId,
    onCancel,
    onLinked,
  }: {
    userId: string
    onCancel: () => void
    onLinked: () => void
  }) => (
    <div>
      <p>Link screen for {userId}</p>
      <button type="button" onClick={onCancel}>
        cancel-link
      </button>
      <button type="button" onClick={onLinked}>
        finish-link
      </button>
    </div>
  ),
}))

afterEach(() => {
  cleanup()
  setAuthTokenGetter(null)
  vi.clearAllMocks()
})

describe('LinkWorkspaceGate', () => {
  it('shows sign-in and a way back when signed out', () => {
    auth.current = {
      isLoaded: true,
      isSignedIn: false,
      userId: null,
      getToken: async () => null,
      signOut: vi.fn(),
    }
    const onCancel = vi.fn()

    render(<LinkWorkspaceGate onCancel={onCancel} onLinked={vi.fn()} />)

    expect(screen.getByText('Mock sign-in')).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'Back to local workspace' }),
    )
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('registers the token getter before rendering the link screen', async () => {
    auth.current = {
      isLoaded: true,
      isSignedIn: true,
      userId: 'user-1',
      getToken: async () => 'test-token',
      signOut: vi.fn(),
    }

    render(<LinkWorkspaceGate onCancel={vi.fn()} onLinked={vi.fn()} />)

    expect(screen.getByText('Link screen for user-1')).toBeInTheDocument()
    await expect(getAuthToken()).resolves.toBe('test-token')
  })

  it('signs out when the API rejects the session', async () => {
    const signOut = vi.fn().mockResolvedValue(undefined)
    auth.current = {
      isLoaded: true,
      isSignedIn: true,
      userId: 'user-1',
      getToken: async () => 'test-token',
      signOut,
    }

    render(<LinkWorkspaceGate onCancel={vi.fn()} onLinked={vi.fn()} />)

    window.dispatchEvent(new Event('driveiq:unauthorized'))
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
  })
})
