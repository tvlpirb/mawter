import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'

import { errorMessage } from '../api/client'
import { formatDateShort } from '../dates'
import {
  ENTITY_LABELS,
  ACTION_LABELS,
  conflictLabel,
  resolutionLabel,
} from '../data/conflict-diff'
import {
  deleteFillUp,
  discardOutboxOperation,
  readAllQuarantinedFillUps,
  readLocalConflicts,
  readOutboxRecords,
  readResolvedConflicts,
  retryFailedOperations,
} from '../data/repository'
import { syncNow, refreshDefaultSyncStatus } from '../data/sync-engine'
import { useSyncStatus } from '../data/sync-status'
import type {
  LocalFillUp,
  LocalVehicle,
  OutboxRecord,
  SyncConflict,
} from '../local/types'
import { isLocalWorkspace } from '../local/workspace'
import { BackLink } from '../components/BackLink'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorState, LoadingState } from '../components/PageState'
import { listVehicles } from '../data/repository'
import { useOnline } from '../offline/connectivity'
import { useStoragePersistence } from '../pwa/storage'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

function operationLabel(record: OutboxRecord): string {
  return `${ACTION_LABELS[record.action] ?? record.action} ${
    ENTITY_LABELS[record.entity] ?? record.entity
  }`
}

const FAILED_ERROR_LABELS: Record<string, string> = {
  access_revoked: 'Access to this vehicle was removed.',
  missing_record: 'The record no longer exists.',
  not_archived: 'Archive the vehicle before deleting it.',
}

function failedErrorLabel(code: string): string {
  return FAILED_ERROR_LABELS[code] ?? code
}

export function SyncPage() {
  const location = useLocation()
  const local = isLocalWorkspace()
  const online = useOnline()
  const status = useSyncStatus()
  const storage = useStoragePersistence()
  const { units } = useUnits()
  const queryClient = useQueryClient()
  const notice = (location.state as { syncNotice?: unknown } | null)?.syncNotice

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [outbox, setOutbox] = useState<OutboxRecord[]>([])
  const [conflicts, setConflicts] = useState<SyncConflict[]>([])
  const [resolved, setResolved] = useState<SyncConflict[]>([])
  const [quarantined, setQuarantined] = useState<LocalFillUp[]>([])
  const [vehicles, setVehicles] = useState<LocalVehicle[]>([])
  const [discardTarget, setDiscardTarget] = useState<LocalFillUp | null>(null)
  const [discarding, setDiscarding] = useState(false)
  const [discardError, setDiscardError] = useState('')

  const load = async () => {
    try {
      const [ops, conflictRows, resolvedRows, quarantinedRows, vehicleRows] =
        await Promise.all([
          readOutboxRecords(),
          readLocalConflicts(),
          readResolvedConflicts(),
          readAllQuarantinedFillUps(),
          listVehicles('all') as Promise<LocalVehicle[]>,
        ])
      setOutbox(ops)
      setConflicts(conflictRows)
      setResolved(resolvedRows)
      setQuarantined(quarantinedRows)
      setVehicles(vehicleRows)
      setError('')
      await refreshDefaultSyncStatus()
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not read sync state.')
    } finally {
      setLoading(false)
    }
  }

  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    void load()
    // Poll while the page is open so counts follow background syncs.
    const timer = setInterval(() => void load(), 5_000)
    return () => clearInterval(timer)
  }, [])
  // oxlint-enable react/set-state-in-effect

  const sync = async () => {
    setBusy(true)
    try {
      await syncNow('manual')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const discard = async (id: string) => {
    await discardOutboxOperation(id)
    await load()
  }

  const retry = async () => {
    setBusy(true)
    try {
      await retryFailedOperations()
      await syncNow('manual')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const confirmDiscard = async () => {
    const target = discardTarget
    if (!target) {
      return
    }
    setDiscarding(true)
    setDiscardError('')
    try {
      // The repository owns the local-first versus REST decision: after
      // `sync_ready` this removes the row and queues a delete, which works
      // offline; during bootstrap it calls DELETE and can fail.
      await deleteFillUp(target.vehicle_id, target.id)
      await queryClient.invalidateQueries({ queryKey: ['fill-ups'] })
      await queryClient.invalidateQueries({ queryKey: ['vehicles'] })
      await refreshDefaultSyncStatus()
      await syncNow('quarantine-discarded')
      await load()
      setDiscardTarget(null)
    } catch (discardFailure) {
      // The row is still there; close the dialog and report the error above
      // the quarantine list so the user can retry if they want.
      setDiscardTarget(null)
      setDiscardError(errorMessage(discardFailure))
    } finally {
      setDiscarding(false)
    }
  }

  const vehicleName = (vehicleId: string | null): string =>
    vehicles.find((vehicle) => vehicle.id === vehicleId)?.name ??
    (vehicleId ? 'Vehicle' : 'Unknown vehicle')

  const hasVehicle = (vehicleId: string): boolean =>
    vehicles.some((vehicle) => vehicle.id === vehicleId)

  const pending = outbox.filter(
    (record) => record.status === 'pending' || record.status === 'sending',
  )
  const failed = outbox.filter((record) => record.status === 'failed')
  const openConflicts = conflicts.filter((conflict) => conflict.status === 'open')

  if (loading) {
    return <LoadingState label="Reading sync state…" />
  }

  return (
    <section className="page sync-page">
      <p className="breadcrumb">
        <BackLink to="/settings">← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Sync</p>
          <h1>Sync &amp; review</h1>
        </div>
        {local ? null : (
          <button
            type="button"
            className="button button--primary"
            onClick={() => void sync()}
            disabled={busy || !online || status.syncing}
          >
            {status.syncing || busy ? 'Syncing…' : 'Sync now'}
          </button>
        )}
      </header>

      {typeof notice === 'string' && notice ? (
        <p className="sync-page__notice" role="status">
          {notice}
        </p>
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}

      {local ? (
        <div className="panel">
          <p className="muted">
            This workspace is stored only on this device. Sign in from Settings
            to preview and link it to an account; the on-device copy stays here
            as a backup.
          </p>
        </div>
      ) : null}

      <div className="panel">
        <fieldset className="fieldset">
          <legend>Status</legend>
          <p className="muted" role="status">
            {status.state === 'synced'
              ? 'Up to date.'
              : status.state === 'syncing'
                ? 'Syncing with the server…'
                : status.state === 'conflicted'
                  ? `${status.conflicts} record${status.conflicts === 1 ? '' : 's'} need review.`
                  : status.state === 'failed'
                    ? `${status.failed} change${status.failed === 1 ? '' : 's'} could not be sent.`
                    : status.pending > 0
                      ? `${status.pending} change${status.pending === 1 ? '' : 's'} waiting to sync.`
                      : 'Waiting for the first sync.'}
            {!online ? ' You are offline; changes stay on this device.' : ''}
          </p>
          {status.lastSyncedAt ? (
            <p className="muted">
              Last synced {new Date(status.lastSyncedAt).toLocaleString()}.
            </p>
          ) : null}
          {status.lastError ? (
            <p className="field__error" role="alert">
              {status.lastError}
            </p>
          ) : null}
        </fieldset>

        <fieldset className="fieldset">
          <legend>Pending changes</legend>
          {pending.length === 0 ? (
            <p className="muted">Nothing waiting to sync.</p>
          ) : (
            <ul className="sync-page__list">
              {pending.map((record) => (
                <li key={record.id} className="sync-page__row">
                  <span>{operationLabel(record)}</span>
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() => void discard(record.id)}
                  >
                    Discard
                  </button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <fieldset className="fieldset">
          <legend>Failed changes</legend>
          {failed.length === 0 ? (
            <p className="muted">No failed changes.</p>
          ) : (
            <>
              <ul className="sync-page__list">
                {failed.map((record) => (
                  <li key={record.id} className="sync-page__row">
                    <span>
                      {operationLabel(record)}
                      {record.last_error
                        ? ` — ${failedErrorLabel(record.last_error)}`
                        : ''}
                    </span>
                    <button
                      type="button"
                      className="button button--ghost button--sm"
                      onClick={() => void discard(record.id)}
                    >
                      Discard
                    </button>
                  </li>
                ))}
              </ul>
              {failed.some(
                (record) => record.last_error === 'access_revoked',
              ) ? (
                <p className="muted">
                  Retry only if access is restored; otherwise discard the
                  change.
                </p>
              ) : null}
              <button
                type="button"
                className="button button--ghost"
                onClick={() => void retry()}
                disabled={busy || !online}
              >
                Retry failed changes
              </button>
            </>
          )}
        </fieldset>
      </div>

      <div className="panel">
        <fieldset className="fieldset">
          <legend>Conflicts ({openConflicts.length})</legend>
          {openConflicts.length === 0 ? (
            <p className="muted">
              No record was edited on two devices. Resolved history is kept for
              30 days.
            </p>
          ) : (
            <ul className="sync-page__list">
              {openConflicts.map((conflict) => (
                <li key={conflict.id} className="sync-page__row">
                  <Link
                    className="sync-page__row-link"
                    to={`/sync/conflicts/${conflict.id}`}
                    viewTransition
                  >
                    <span>{conflictLabel(conflict)}</span>
                    <span className="muted">
                      {vehicleName(conflict.vehicle_id)} ·{' '}
                      {formatDateShort(conflict.created_at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {openConflicts.length > 0 ? (
            <p className="muted">
              Both versions are kept until you choose one. Open a record to
              compare the fields and resolve it.
            </p>
          ) : null}
        </fieldset>

        {resolved.length > 0 ? (
          <fieldset className="fieldset">
            <legend>Recently resolved ({resolved.length})</legend>
            <ul className="sync-page__list">
              {resolved.map((conflict) => (
                <li key={conflict.id} className="sync-page__row">
                  <span>{conflictLabel(conflict)}</span>
                  <span className="muted">
                    {resolutionLabel(conflict.resolution)} ·{' '}
                    {formatDateShort(conflict.resolved_at ?? '')}
                  </span>
                </li>
              ))}
            </ul>
            <p className="muted">
              Resolved history is read-only and kept for 30 days after the
              choice.
            </p>
          </fieldset>
        ) : null}

        <fieldset className="fieldset">
          <legend>Quarantined fill-ups ({quarantined.length})</legend>
          {discardError ? (
            <p className="field__error" role="alert">
              {discardError}
            </p>
          ) : null}
          {quarantined.length === 0 ? (
            <p className="muted">No fill-ups are waiting for review.</p>
          ) : (
            <ul className="sync-page__list">
              {quarantined.map((fillUp) => (
                <li key={fillUp.id} className="sync-page__row">
                  <span>
                    {vehicleName(fillUp.vehicle_id)} ·{' '}
                    {formatDateShort(fillUp.filled_at)} ·{' '}
                    {formatOdometer(fillUp.odometer_km, units)} ·{' '}
                    <span className="muted">
                      {fillUp.quarantine_reason ?? 'Out of odometer order'}
                    </span>
                  </span>
                  {fillUp.sync_state === 'conflict' ? (
                    <span className="muted">
                      Resolve this record&rsquo;s conflict first.
                    </span>
                  ) : (
                    <span className="sync-page__actions">
                      {hasVehicle(fillUp.vehicle_id) ? (
                        <Link
                          className="button button--ghost button--sm"
                          to={`/vehicles/${fillUp.vehicle_id}/fill-ups/${fillUp.id}/edit?from=sync`}
                          viewTransition
                        >
                          Correct
                        </Link>
                      ) : (
                        <span className="muted">Vehicle no longer available</span>
                      )}
                      <button
                        type="button"
                        className="button button--ghost button--sm"
                        onClick={() => {
                          setDiscardError('')
                          setDiscardTarget(fillUp)
                        }}
                      >
                        Discard
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="muted">
            Quarantined fill-ups are excluded from totals and charts until they
            are corrected or discarded.
          </p>
        </fieldset>
      </div>

      <div className="panel">
        <fieldset className="fieldset">
          <legend>Storage &amp; backup</legend>
          <p className="muted" role="status">
            {storage.status === 'granted'
              ? 'Persistent storage is on.'
              : storage.status === 'not-granted'
                ? 'Persistent storage is not granted; the browser may clear this data under pressure.'
                : storage.status === 'unsupported'
                  ? 'This browser does not report storage persistence.'
                  : 'Checking storage persistence…'}
          </p>
          <p className="muted">
            Export a CSV from <Link to="/settings">Settings</Link> for a manual
            backup.
          </p>
        </fieldset>
      </div>

      <ConfirmDialog
        open={discardTarget !== null}
        title="Discard this fill-up?"
        message="It will be deleted on every device and removed from your log. This cannot be undone."
        confirmLabel="Discard"
        busy={discarding}
        destructive
        onConfirm={() => void confirmDiscard()}
        onCancel={() => {
          if (!discarding) {
            setDiscardTarget(null)
            setDiscardError('')
          }
        }}
      />
    </section>
  )
}
