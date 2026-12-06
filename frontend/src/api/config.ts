const DEFAULT_API_BASE_URL = 'http://localhost:8000'

/** Resolve the API base URL from build/start-time configuration. */
export function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined
  const base = configured?.trim() ? configured.trim() : DEFAULT_API_BASE_URL
  return base.replace(/\/+$/, '')
}
