import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { apiRequest } from '../src/api/client'
import { setCurrentUserId } from '../src/auth/session'
import { setAuthTokenGetter } from '../src/auth/token'
import { enqueueOp, pendingCount } from '../src/offline/queue'

const store = vi.hoisted(() => new Map<string, unknown>())

vi.mock('idb-keyval', () => ({
  get: (key: string) => Promise.resolve(store.get(key)),
  set: (key: string, value: unknown) => {
    store.set(key, value)
    return Promise.resolve()
  },
  del: (key: string) => {
    store.delete(key)
    return Promise.resolve()
  },
  clear: () => {
    store.clear()
    return Promise.resolve()
  },
}))

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  store.clear()
  window.dispatchEvent(new Event('online'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  setCurrentUserId(null)
  setAuthTokenGetter(null)
})

describe('authenticated requests', () => {
  it('sends the bearer token when signed in', async () => {
    setAuthTokenGetter(async () => 'test-token')
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [] }))
    vi.stubGlobal('fetch', fetchMock)

    await apiRequest('/api/v1/vehicles')

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer test-token')
  })

  it('omits the header when signed out', async () => {
    setAuthTokenGetter(null)
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [] }))
    vi.stubGlobal('fetch', fetchMock)

    await apiRequest('/api/v1/vehicles')

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect((init.headers as Headers).get('Authorization')).toBeNull()
  })

  it('signals the auth gate when an authenticated request returns 401', async () => {
    setAuthTokenGetter(async () => 'test-token')
    const listener = vi.fn()
    window.addEventListener('driveiq:unauthorized', listener)

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    )

    await expect(apiRequest('/api/v1/vehicles')).rejects.toBeTruthy()
    expect(listener).toHaveBeenCalled()

    window.removeEventListener('driveiq:unauthorized', listener)
  })

  it('does not sign out on a 401 when no token was sent', async () => {
    setAuthTokenGetter(async () => null)
    const listener = vi.fn()
    window.addEventListener('driveiq:unauthorized', listener)

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    )

    await expect(apiRequest('/api/v1/vehicles')).rejects.toBeTruthy()
    expect(listener).not.toHaveBeenCalled()

    window.removeEventListener('driveiq:unauthorized', listener)
  })
})

describe('per-user offline queue', () => {
  it('keeps each account’s queued writes separate', async () => {
    setCurrentUserId('alice')
    await enqueueOp({ id: 'a', kind: 'delete-vehicle', vehicleId: 'v1' })
    expect(await pendingCount()).toBe(1)

    setCurrentUserId('bob')
    expect(await pendingCount()).toBe(0)
    await enqueueOp({ id: 'b', kind: 'delete-vehicle', vehicleId: 'v1' })
    expect(await pendingCount()).toBe(1)

    setCurrentUserId('alice')
    expect(await pendingCount()).toBe(1)
  })
})
