import { useEffect, useRef, useState } from 'react'

import { syncNow } from '../data/sync-engine'
import { checkHealth, type HealthStatus } from '../health'
import { isLocalWorkspace } from '../local/workspace'
import { runSync } from '../offline/sync'
import { queryClient } from '../query-client'

type ConnectivityState = 'checking' | 'syncing' | 'synced' | HealthStatus

const LABELS: Record<ConnectivityState, string> = {
  checking: 'Checking backend…',
  syncing: 'Syncing…',
  synced: 'Synced',
  connected: 'Connected',
  disconnected: 'Disconnected',
}

/**
 * Reports API reachability and doubles as a manual sync control: tapping it
 * replays queued writes, refreshes cached data, and re-checks health.
 */
export function ConnectivityBadge() {
  const local = isLocalWorkspace()
  const [state, setState] = useState<ConnectivityState>('checking')
  const activeRef = useRef(true)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const syncingRef = useRef(false)

  useEffect(() => {
    activeRef.current = true
    if (local) {
      return () => {
        activeRef.current = false
      }
    }
    const run = async () => {
      try {
        const result = await checkHealth()
        if (activeRef.current) {
          setState(result)
        }
      } catch {
        if (activeRef.current) {
          setState('disconnected')
        }
      }
    }
    void run()
    return () => {
      activeRef.current = false
      if (timerRef.current) {
        clearTimeout(timerRef.current)
      }
    }
  }, [local])

  const sync = async () => {
    if (local || syncingRef.current) {
      return
    }
    syncingRef.current = true
    setState('syncing')
    try {
      // The sync engine owns account databases; the legacy REST replay is the
      // bootstrap/test fallback when no authenticated engine is running.
      const result = await syncNow('manual')
      if (!result.handled) {
        await runSync()
      }
      await queryClient.invalidateQueries()
      const health = await checkHealth()
      if (!activeRef.current) {
        return
      }
      if (health === 'connected') {
        setState('synced')
        timerRef.current = setTimeout(() => {
          if (activeRef.current) {
            setState('connected')
          }
        }, 1500)
      } else {
        setState('disconnected')
      }
    } catch {
      if (activeRef.current) {
        setState('disconnected')
      }
    } finally {
      syncingRef.current = false
    }
  }

  if (local) {
    return (
      <span
        className="connectivity connectivity--local"
        data-testid="connectivity"
        title="Data is stored on this device only"
      >
        <span className="dot" aria-hidden="true" />
        <span>Local only</span>
      </span>
    )
  }

  return (
    <button
      type="button"
      className={`connectivity connectivity--${state}`}
      data-testid="connectivity"
      aria-label="Sync now"
      title="Sync now"
      onClick={() => void sync()}
    >
      {state === 'syncing' ? (
        <span className="spinner" aria-hidden="true" />
      ) : (
        <span className="dot" aria-hidden="true" />
      )}
      <span aria-live="polite">{LABELS[state]}</span>
    </button>
  )
}
