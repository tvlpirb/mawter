import { useEffect, useRef, useState } from 'react'

import { isLocalWorkspace } from '../local/workspace'
import { isOnline, useOnline } from '../offline/connectivity'
import { pendingCount, subscribeQueue } from '../offline/queue'
import { runSync } from '../offline/sync'

/**
 * Replays queued offline writes when online and shows pending-sync state.
 * Local-only workspaces have an outbox for a future account link, but no
 * sync service, so the status stays out of the way.
 */
export function SyncStatus() {
  const local = isLocalWorkspace()
  const online = useOnline()
  const [pending, setPending] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const syncingRef = useRef(false)

  useEffect(() => {
    const update = () => {
      void pendingCount().then(setPending)
    }
    update()
    return subscribeQueue(update)
  }, [local])

  useEffect(() => {
    if (local || !online || pending === 0) {
      return
    }
    let cancelled = false
    const attempt = async () => {
      if (cancelled || syncingRef.current || !isOnline()) {
        return
      }
      syncingRef.current = true
      setSyncing(true)
      try {
        await runSync()
        void pendingCount().then(setPending)
      } finally {
        syncingRef.current = false
        if (!cancelled) {
          setSyncing(false)
        }
      }
    }
    void attempt()
    const timer = setInterval(() => void attempt(), 15_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [local, online, pending])

  if (local) {
    return null
  }

  if (!online) {
    return (
      <div className="sync-status sync-status--offline" role="status">
        Offline
        {pending > 0 ? ` · ${pending} change${pending === 1 ? '' : 's'} pending` : ''}
      </div>
    )
  }

  if (pending > 0) {
    return (
      <div className="sync-status sync-status--pending" role="status">
        {syncing
          ? 'Syncing…'
          : `${pending} change${pending === 1 ? '' : 's'} pending`}
      </div>
    )
  }

  return null
}
