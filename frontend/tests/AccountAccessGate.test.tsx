import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'

import { AccountAccessGate } from '../src/components/AccountAccessGate'
import { setCurrentUserId } from '../src/auth/session'
import { accountDatabaseName } from '../src/local/db'
import {
  resetSyncReadyCache,
  SYNC_READY_KEY,
  writeSyncMeta,
} from '../src/local/sync-meta'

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

function renderGate(onSignOut = vi.fn()) {
  return render(
    <AccountAccessGate userId="user-1" onSignOut={onSignOut}>
      <p>Account app</p>
    </AccountAccessGate>,
  )
}

afterEach(() => {
  cleanup()
  setCurrentUserId(null)
  resetSyncReadyCache()
  vi.unstubAllGlobals()
})

describe('AccountAccessGate', () => {
  it('opens instantly from a completed local pull without a network check', async () => {
    setCurrentUserId('user-1')
    await writeSyncMeta(
      SYNC_READY_KEY,
      true,
      accountDatabaseName('user-1'),
    )
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('offline'))
    vi.stubGlobal('fetch', fetchMock)

    renderGate()

    expect(await screen.findByText('Account app')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('renders the app for an existing account', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(account)))

    renderGate()

    expect(await screen.findByText('Account app')).toBeInTheDocument()
  })

  it('claims an account with an invite code when registration is closed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { detail: 'Registration is closed. An invite code is required.' },
          403,
        ),
      )
      .mockResolvedValueOnce(jsonResponse(account))
    vi.stubGlobal('fetch', fetchMock)

    renderGate()

    expect(
      await screen.findByRole('heading', { name: 'An invite is required' }),
    ).toBeInTheDocument()
    const input = screen.getByLabelText('Invite code')
    fireEvent.change(input, { target: { value: 'abcd-efgh-jklm-npqr' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByText('Account app')).toBeInTheDocument()
    const claimCall = fetchMock.mock.calls[1]
    const headers = new Headers(claimCall?.[1]?.headers)
    expect(headers.get('X-OdoJournal-Invite-Code')).toBe('abcd-efgh-jklm-npqr')
  })

  it('shows an error for a rejected invite code', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            { detail: 'Registration is closed. An invite code is required.' },
            403,
          ),
        )
        .mockResolvedValueOnce(
          jsonResponse(
            { detail: 'That invite code is invalid, used, or revoked.' },
            403,
          ),
        ),
    )

    renderGate()
    await screen.findByRole('heading', { name: 'An invite is required' })
    fireEvent.change(screen.getByLabelText('Invite code'), {
      target: { value: 'AAAA-BBBB-CCCC-DDDD' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    expect(
      await screen.findByText(
        'That invite code is invalid, used, or revoked.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('Account app')).not.toBeInTheDocument()
  })

  it('offers retry and sign out when the account check fails', async () => {
    const onSignOut = vi.fn()
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce(jsonResponse(account)),
    )

    renderGate(onSignOut)

    expect(
      await screen.findByRole('heading', {
        name: 'Couldn’t check your account',
      }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Account app')).toBeInTheDocument()

    cleanup()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    )
    renderGate(onSignOut)
    await screen.findByRole('heading', { name: 'Couldn’t check your account' })
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(onSignOut).toHaveBeenCalledTimes(1))
  })
})
