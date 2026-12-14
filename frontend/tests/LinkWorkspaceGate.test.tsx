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

const account = {
  id: 'user-1',
  email: 'person@example.com',
  display_name: 'Person',
  is_admin: false,
  attachment_quota_bytes: 50 * 1024 * 1024,
  last_sync_at: null,
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  cleanup()
  setAuthTokenGetter(null)
  vi.unstubAllGlobals()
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
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(account)))

    render(<LinkWorkspaceGate onCancel={vi.fn()} onLinked={vi.fn()} />)

    expect(await screen.findByText('Link screen for user-1')).toBeInTheDocument()
    await expect(getAuthToken()).resolves.toBe('test-token')
  })

  it('requires an invite before linking when registration is closed', async () => {
    auth.current = {
      isLoaded: true,
      isSignedIn: true,
      userId: 'user-1',
      getToken: async () => 'test-token',
      signOut: vi.fn(),
    }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          { detail: 'Registration is closed. An invite code is required.' },
          403,
        ),
      ),
    )

    render(<LinkWorkspaceGate onCancel={vi.fn()} onLinked={vi.fn()} />)

    expect(
      await screen.findByRole('heading', { name: 'An invite is required' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Link screen for user-1')).not.toBeInTheDocument()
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
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(account)))

    render(<LinkWorkspaceGate onCancel={vi.fn()} onLinked={vi.fn()} />)

    window.dispatchEvent(new Event('odojournal:unauthorized'))
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
  })
})
