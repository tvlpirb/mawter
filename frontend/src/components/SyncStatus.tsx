import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { useSyncStatus } from '../data/sync-status'
import { refreshDefaultSyncStatus } from '../data/sync-engine'
import { isLocalWorkspace } from '../local/workspace'
import { useOnline } from '../offline/connectivity'
import { subscribeQueue } from '../offline/queue'

/** How long the "Synced" confirmation stays after a successful sync. */
const SYNCED_NOTICE_MS = 3000

type SyncedNotice = {
  /** The sync this notice belongs to (`lastSyncedAt`, or the first pull). */
  key: string
  /** The screen that was open when the sync finished. */
  path: string
}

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
  const location = useLocation()
  const pathRef = useRef(location.pathname)
  const [syncedNotice, setSyncedNotice] = useState<SyncedNotice | null>(null)

  // A confirmation belongs to the screen where it appeared: changing screens
  // ends it instead of carrying it onto the next one.
  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    pathRef.current = location.pathname
    setSyncedNotice(null)
  }, [location.pathname])

  // "Synced" is a transient confirmation, not a permanent shell control. A
  // queued push or a failure still shows until it is resolved.
  useEffect(() => {
    if (status.state !== 'synced') {
      setSyncedNotice(null)
      return
    }
    setSyncedNotice({
      key: status.lastSyncedAt ?? 'ready',
      path: pathRef.current,
    })
    const timer = setTimeout(() => setSyncedNotice(null), SYNCED_NOTICE_MS)
    return () => clearTimeout(timer)
  }, [status.state, status.lastSyncedAt])
  // oxlint-enable react/set-state-in-effect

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

  if (status.state === 'synced') {
    const showing =
      syncedNotice !== null &&
      syncedNotice.key === (status.lastSyncedAt ?? 'ready') &&
      syncedNotice.path === location.pathname
    if (!showing) {
      return null
    }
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
