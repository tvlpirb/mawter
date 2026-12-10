import { useEffect } from 'react'
import { Link } from 'react-router-dom'

import { useSyncStatus } from '../data/sync-status'
import { refreshDefaultSyncStatus } from '../data/sync-engine'
import { isLocalWorkspace } from '../local/workspace'
import { useOnline } from '../offline/connectivity'
import { subscribeQueue } from '../offline/queue'

function labelFor(status: ReturnType<typeof useSyncStatus>): string {
  const change = (count: number) =>
    `${count} change${count === 1 ? '' : 's'}`
  switch (status.state) {
    case 'syncing':
      return 'Syncing…'
    case 'conflicted':
      return `${status.conflicts} conflict${status.conflicts === 1 ? '' : 's'}`
    case 'failed':
      return status.failed > 0
        ? `${status.failed} failed`
        : 'Sync needs attention'
    case 'pending':
      return status.pending > 0
        ? `${change(status.pending)} pending`
        : 'Waiting to sync'
    case 'synced':
      return 'Synced'
    default:
      return 'Local only'
  }
}

/**
 * Compact sync state in the app frame. Tapping opens the `/sync` review screen;
 * the engine handles retries, so this control never blocks navigation.
 */
export function SyncStatus() {
  const local = isLocalWorkspace()
  const online = useOnline()
  const status = useSyncStatus()

  useEffect(() => {
    if (local) {
      return
    }
    void refreshDefaultSyncStatus()
    return subscribeQueue(() => {
      void refreshDefaultSyncStatus()
    })
  }, [local])

  if (local || status.state === 'local-only') {
    return null
  }

  if (!online) {
    return (
      <div className="sync-status sync-status--offline" role="status">
        Offline
        {status.pending > 0
          ? ` · ${status.pending} change${status.pending === 1 ? '' : 's'} pending`
          : ''}
      </div>
    )
  }

  return (
    <Link
      to="/sync"
      className={`sync-status sync-status--${status.state}`}
      role="status"
      aria-label={`Sync status: ${labelFor(status)}. Open sync settings.`}
      viewTransition
    >
      {status.syncing ? <span className="spinner" aria-hidden="true" /> : null}
      <span>{labelFor(status)}</span>
    </Link>
  )
}
