import { afterEach, describe, expect, it, vi } from 'vitest'

import { checkHealth, HEALTH_TIMEOUT_MS, resolveApiBaseUrl } from '../src/health'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('checkHealth', () => {
  it('reports connected for a healthy 200 response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'ok', database: 'connected' }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(checkHealth('http://api.test')).resolves.toBe('connected')
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/health', expect.anything())
  })

  it('reports disconnected for a non-2xx response', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ status: 'unhealthy', database: 'disconnected' }, 503))
    vi.stubGlobal('fetch', fetchMock)

    await expect(checkHealth('http://api.test')).resolves.toBe('disconnected')
  })

  it('reports disconnected for a 200 body that does not report ok', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'starting' }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(checkHealth('http://api.test')).resolves.toBe('disconnected')
  })

  it('reports disconnected when the network request fails', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(checkHealth('http://api.test')).resolves.toBe('disconnected')
  })

  it('aborts and reports disconnected after the timeout', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = checkHealth('http://api.test')
    await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS)

    await expect(result).resolves.toBe('disconnected')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('resolveApiBaseUrl', () => {
  it('defaults to the documented local backend origin', () => {
    vi.stubEnv('VITE_API_BASE_URL', '')

    expect(resolveApiBaseUrl()).toBe('http://localhost:8000')
  })

  it('uses the configured base URL', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/')

    expect(resolveApiBaseUrl()).toBe('https://api.example.test')
  })
})
