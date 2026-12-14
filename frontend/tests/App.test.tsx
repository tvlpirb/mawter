import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

import App from '../src/App'
import { completeOnboarding } from '../src/onboarding/state'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  // These tests exercise the existing account/server flow. The first-launch
  // choice is covered separately in workspace-choice.test.tsx.
  localStorage.setItem('odojournal.workspace', 'account')
  completeOnboarding()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('App connectivity indicator', () => {
  it('shows checking before the health request settles', () => {
    let resolveFetch: ((response: Response) => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve
          }),
      ),
    )

    render(<App />)

    expect(screen.getByTestId('connectivity')).toHaveTextContent('Checking backend…')
    resolveFetch?.(jsonResponse({ status: 'ok', database: 'connected' }))
  })

  it('shows connected for a healthy backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ status: 'ok', database: 'connected' })),
    )

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('connectivity')).toHaveTextContent('Connected')
    })
  })

  it('shows disconnected when the backend cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('connectivity')).toHaveTextContent('Disconnected')
    })
  })
})
