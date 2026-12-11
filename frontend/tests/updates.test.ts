import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  checkForUpdates,
  fetchDeployedVersion,
  isUpdateAvailable,
} from '../src/pwa/updates'

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubFetch(payload: unknown, ok = true): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok,
      status: ok ? 200 : 503,
      json: async () => payload,
    }),
  )
}

describe('isUpdateAvailable', () => {
  it('compares the served build SHA with the running build', () => {
    expect(
      isUpdateAvailable({ version: '1.2.1', build: 'abc1234' }, 'abc1234', '1.2.0'),
    ).toBe(false)
    expect(
      isUpdateAvailable({ version: '1.2.1', build: 'def5678' }, 'abc1234', '1.2.0'),
    ).toBe(true)
  })

  it('treats a real deployed build as an update over a dev build', () => {
    expect(
      isUpdateAvailable({ version: '1.2.0', build: 'dev' }, 'dev', '1.2.0'),
    ).toBe(false)
    expect(
      isUpdateAvailable({ version: '1.2.0', build: 'abc1234' }, 'dev', '1.2.0'),
    ).toBe(true)
    expect(
      isUpdateAvailable({ version: '1.2.1', build: 'dev' }, 'dev', '1.2.0'),
    ).toBe(true)
  })

  it('treats a missing manifest as no known update', () => {
    expect(isUpdateAvailable(null, 'abc1234', '1.2.0')).toBe(false)
  })
})

describe('fetchDeployedVersion', () => {
  it('returns the served version and build', async () => {
    stubFetch({ version: '1.2.1', build: 'def5678' })
    await expect(fetchDeployedVersion()).resolves.toEqual({
      version: '1.2.1',
      build: 'def5678',
    })
  })

  it('returns null for a non-OK response or malformed payload', async () => {
    stubFetch({ version: '1.2.1', build: 'def5678' }, false)
    await expect(fetchDeployedVersion()).resolves.toBeNull()

    stubFetch({ version: 42 })
    await expect(fetchDeployedVersion()).resolves.toBeNull()
  })

  it('returns null when the request throws', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(fetchDeployedVersion()).resolves.toBeNull()
  })
})

describe('checkForUpdates', () => {
  it('reports current and available builds', async () => {
    // The test build uses the "dev" fallback, so compare versions.
    stubFetch({ version: __APP_VERSION__, build: 'dev' })
    await expect(checkForUpdates()).resolves.toMatchObject({
      status: 'current',
      deployed: { build: 'dev' },
    })

    stubFetch({ version: '9.9.9', build: 'dev' })
    await expect(checkForUpdates()).resolves.toMatchObject({
      status: 'available',
      deployed: { build: 'dev' },
    })
  })

  it('reports unknown when the manifest cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    await expect(checkForUpdates()).resolves.toEqual({
      status: 'unknown',
      deployed: null,
    })
  })
})
