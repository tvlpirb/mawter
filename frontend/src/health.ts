export type HealthStatus = 'connected' | 'disconnected'

const DEFAULT_API_BASE_URL = 'http://localhost:8000'
export const HEALTH_TIMEOUT_MS = 5_000

/** Resolve the API base URL from build/start-time configuration. */
export function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined
  const base = configured?.trim() ? configured.trim() : DEFAULT_API_BASE_URL
  return base.replace(/\/+$/, '')
}

/**
 * Probe the backend health endpoint.
 *
 * Returns `connected` only for a 2xx response whose body reports
 * `status: "ok"`. Network failures, timeouts, and non-2xx responses all
 * resolve to `disconnected` so callers never need error handling.
 */
export async function checkHealth(baseUrl: string = resolveApiBaseUrl()): Promise<HealthStatus> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS)

  try {
    const response = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) {
      return 'disconnected'
    }

    const body: unknown = await response.json()
    const status = (body as { status?: unknown } | null)?.status
    return status === 'ok' ? 'connected' : 'disconnected'
  } catch {
    return 'disconnected'
  } finally {
    clearTimeout(timer)
  }
}
