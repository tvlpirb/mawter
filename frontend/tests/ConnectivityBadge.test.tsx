import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { ConnectivityBadge } from '../src/components/ConnectivityBadge'

function healthResponse(): Response {
  return new Response(JSON.stringify({ status: 'ok', database: 'connected' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ConnectivityBadge', () => {
  it('shows the initial connection state', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(healthResponse()))

    render(<ConnectivityBadge />)

    expect(screen.getByTestId('connectivity')).toHaveTextContent(
      'Checking backend…',
    )
    await waitFor(() =>
      expect(screen.getByTestId('connectivity')).toHaveTextContent('Connected'),
    )
  })

  it('syncs when tapped and confirms completion', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(healthResponse()))
    vi.stubGlobal('fetch', fetchMock)

    render(<ConnectivityBadge />)
    await waitFor(() =>
      expect(screen.getByTestId('connectivity')).toHaveTextContent('Connected'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }))

    await waitFor(() =>
      expect(screen.getByTestId('connectivity')).toHaveTextContent('Synced'),
    )
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2)
  })
})
