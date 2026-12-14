import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  readReviewCounts,
  readVehicleReviewCounts,
  type ReviewCounts,
} from '../data/repository'
import { subscribeSyncStatus } from '../data/sync-status'
import { isLocalWorkspace } from '../local/workspace'
import { subscribeQueue } from '../offline/queue'

const ZERO: ReviewCounts = {
  conflicts: 0,
  quarantined: 0,
  failed: 0,
  total: 0,
}

function sameCounts(left: ReviewCounts, right: ReviewCounts): boolean {
  return (
    left.conflicts === right.conflicts &&
    left.quarantined === right.quarantined &&
    left.failed === right.failed &&
    left.total === right.total
  )
}

type Props = {
  /** Scope every count to one vehicle; omit for the whole workspace. */
  vehicleId?: string
  className?: string
}

/**
 * An inline prompt in normal page flow (not the fixed app-frame slot) when a
 * conflict, quarantined fill-up, or failed change needs review.
 */
export function SyncReviewBanner({ vehicleId, className }: Props) {
  const local = isLocalWorkspace()
  const [counts, setCounts] = useState<ReviewCounts>(ZERO)

  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    if (local) {
      return
    }
    let cancelled = false
    const reload = () => {
      void (vehicleId
        ? readVehicleReviewCounts(vehicleId)
        : readReviewCounts()
      ).then((next) => {
        if (!cancelled) {
          setCounts((previous) =>
            sameCounts(previous, next) ? previous : next,
          )
        }
      })
    }
    reload()
    const unsubscribeQueue = subscribeQueue(reload)
    const unsubscribeStatus = subscribeSyncStatus(reload)
    const onLocalWrite = () => reload()
    window.addEventListener('odojournal:local-write', onLocalWrite)
    return () => {
      cancelled = true
      unsubscribeQueue()
      unsubscribeStatus()
      window.removeEventListener('odojournal:local-write', onLocalWrite)
    }
  }, [local, vehicleId])
  // oxlint-enable react/set-state-in-effect

  if (local || counts.total === 0) {
    return null
  }

  const summary =
    counts.total === 1
      ? '1 record needs review'
      : `${counts.total} records need review`
  const classes = ['sync-review-banner', className].filter(Boolean).join(' ')

  return (
    <Link
      className={classes}
      to="/sync"
      viewTransition
      aria-label={`${summary}. Open Sync.`}
    >
      <span className="sync-review-banner__summary">{summary}</span>
      <span className="sync-review-banner__action" aria-hidden="true">
        Open Sync
      </span>
    </Link>
  )
}
