import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { ApiError, errorMessage } from '../api/client'
import { resolveConflict } from '../api/sync'
import { BackLink } from '../components/BackLink'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { LoadingState } from '../components/PageState'
import { useCurrency } from '../currency-context'
import {
  buildConflictDiff,
  conflictLabel,
  type ConflictDiff,
} from '../data/conflict-diff'
import { applyConflictResolution } from '../data/conflict-resolution'
import { readLocalVehicle } from '../data/repository'
import {
  readLocalConflict,
  refreshDefaultSyncStatus,
  syncNow,
} from '../data/sync-engine'
import { formatDateShort } from '../dates'
import { maintenanceTypeLabel } from '../maintenance-types'
import type { SyncConflict } from '../local/types'
import { isLocalWorkspace } from '../local/workspace'
import { useOnline } from '../offline/connectivity'
import { formatOdometer, type UnitSystem } from '../units'
import { useUnits } from '../units-context'

type Choice = 'server' | 'local'

type StaleVersion = {
  detail: string
  record: Record<string, unknown> | null
  deleted: boolean
  revision: number | null
}

function payloadName(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const name = (value as Record<string, unknown>).name
  return typeof name === 'string' && name ? name : null
}

async function vehicleNameFor(conflict: SyncConflict): Promise<string | null> {
  if (conflict.entity === 'vehicle') {
    return (
      payloadName(conflict.server_payload) ??
      payloadName(conflict.incoming_payload)
    )
  }
  if (!conflict.vehicle_id) {
    return null
  }
  const vehicle = await readLocalVehicle(conflict.vehicle_id)
  return vehicle?.name ?? null
}

function recordSummary(
  conflict: SyncConflict,
  record: Record<string, unknown>,
  units: UnitSystem,
): string {
  if (conflict.entity === 'vehicle') {
    return typeof record.name === 'string' ? record.name : 'Vehicle'
  }
  if (conflict.entity === 'fill_up') {
    const parts: string[] = []
    if (typeof record.filled_at === 'string') {
      parts.push(formatDateShort(record.filled_at))
    }
    if (typeof record.odometer_km === 'number') {
      parts.push(formatOdometer(record.odometer_km, units))
    }
    return parts.join(' · ') || 'Fill-up'
  }
  if (conflict.entity === 'maintenance') {
    const parts: string[] = []
    if (typeof record.service_type === 'string') {
      parts.push(maintenanceTypeLabel(record.service_type))
    }
    if (typeof record.performed_at === 'string') {
      parts.push(formatDateShort(record.performed_at))
    }
    return parts.join(' · ') || 'Maintenance record'
  }
  return typeof record.service_type === 'string'
    ? maintenanceTypeLabel(record.service_type)
    : 'Reminder'
}

function staleFromError(error: ApiError): StaleVersion {
  const body =
    error.body && typeof error.body === 'object' && !Array.isArray(error.body)
      ? (error.body as Record<string, unknown>)
      : {}
  const record =
    body.record && typeof body.record === 'object' && !Array.isArray(body.record)
      ? (body.record as Record<string, unknown>)
      : null
  return {
    detail: typeof body.detail === 'string' ? body.detail : error.detail,
    record,
    deleted: body.deleted === true,
    revision: typeof body.revision === 'number' ? body.revision : null,
  }
}

function dialogCopy(
  conflict: SyncConflict,
  choice: Choice,
): { title: string; message: string } {
  if (choice === 'server') {
    return conflict.server_deleted
      ? {
          title: 'Keep the server deletion?',
          message:
            "The record stays deleted on the server. This device's version is hidden and retained on the server for 30 days.",
        }
      : {
          title: 'Keep the server version?',
          message:
            "The server version is kept. This device's version is hidden and retained on the server for 30 days.",
        }
  }
  return conflict.incoming_deleted
    ? {
        title: "Keep this device's deletion?",
        message:
          'The record is deleted on the server. The server version is hidden and retained on the server for 30 days.',
      }
    : {
        title: "Keep this device's version?",
        message:
          "This device's version is kept. The server version is hidden and retained on the server for 30 days.",
      }
}

function SideColumn({
  title,
  side,
  diff,
  deleted,
}: {
  title: string
  side: 'server' | 'local'
  diff: ConflictDiff
  deleted: boolean
}) {
  return (
    <section className="conflict-diff__side" aria-label={title}>
      <h3>{title}</h3>
      {deleted ? (
        <div className="conflict-diff__deleted" role="note">
          <strong>Deleted</strong>
          <p>This side removed the record.</p>
        </div>
      ) : (
        <dl className="conflict-diff__values">
          {diff.fields.map((field) => (
            <div key={field.key}>
              <dt>{field.label}</dt>
              <dd
                className={
                  field.multiline ? 'conflict-diff__multiline' : undefined
                }
              >
                {field[side]}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

export function ConflictPage() {
  const { conflictId = '' } = useParams()
  const navigate = useNavigate()
  const local = isLocalWorkspace()
  const online = useOnline()
  const { units } = useUnits()
  const { symbol } = useCurrency()

  const [loading, setLoading] = useState(!local)
  const [conflict, setConflict] = useState<SyncConflict | null>(null)
  const [vehicleName, setVehicleName] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [stale, setStale] = useState<StaleVersion | null>(null)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [resolving, setResolving] = useState(false)

  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    if (local) {
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const found = await readLocalConflict(conflictId)
        if (cancelled) {
          return
        }
        setConflict(found ?? null)
        if (found) {
          const name = await vehicleNameFor(found)
          if (!cancelled) {
            setVehicleName(name)
          }
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(errorMessage(loadError))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [conflictId, local])
  // oxlint-enable react/set-state-in-effect

  const diff = useMemo(
    () => (conflict ? buildConflictDiff(conflict, { units, symbol }) : null),
    [conflict, units, symbol],
  )

  const openChoice = (next: Choice) => {
    if (!online || resolving) {
      return
    }
    setError('')
    setChoice(next)
  }

  const confirmResolution = async () => {
    if (!conflict || !choice) {
      return
    }
    setResolving(true)
    setError('')
    try {
      const result = await resolveConflict(conflict.id, choice)
      await applyConflictResolution(conflict, result)
      await refreshDefaultSyncStatus()
      navigate('/sync', {
        replace: true,
        state: {
          syncNotice:
            choice === 'server'
              ? 'Kept the server version.'
              : "Kept this device's version.",
        },
      })
    } catch (resolveError) {
      if (resolveError instanceof ApiError && resolveError.status === 409) {
        setStale(staleFromError(resolveError))
        setChoice(null)
        await refreshDefaultSyncStatus()
        try {
          // The mirror may hold a newer conflict after the pull; show it
          // rather than the version the user just tried to keep.
          await syncNow('conflict-stale')
          const found = await readLocalConflict(conflictId)
          setConflict(found ?? null)
          if (found) {
            setVehicleName(await vehicleNameFor(found))
          }
        } catch {
          // Keep the returned 409 version visible if the repair pull fails.
        }
      } else {
        setError(errorMessage(resolveError))
      }
    } finally {
      setResolving(false)
      setChoice(null)
    }
  }

  if (local) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/sync">← Back</BackLink>
        </p>
        <div className="empty-state">
          <h1>No conflicts in this workspace</h1>
          <p>
            This workspace is stored only on this device, so there is nothing
            to reconcile.
          </p>
          <Link className="button button--primary" to="/sync" viewTransition>
            Back to Sync
          </Link>
        </div>
      </section>
    )
  }

  if (loading) {
    return <LoadingState label="Reading conflict…" />
  }

  if (!conflict || !diff) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/sync">← Back</BackLink>
        </p>
        <div className="empty-state">
          <h1>This conflict is no longer here</h1>
          <p>
            {stale?.detail ??
              'It was resolved on another device or has passed the 30-day retention window.'}
          </p>
          <Link className="button button--primary" to="/sync" viewTransition>
            Back to Sync
          </Link>
        </div>
      </section>
    )
  }

  const copy = choice ? dialogCopy(conflict, choice) : null

  return (
    <section className="page conflict-page">
      <p className="breadcrumb">
        <BackLink to="/sync">← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Review conflict</p>
          <h1>{conflictLabel(conflict)}</h1>
          <p className="subtitle">
            {vehicleName ?? 'Vehicle'} · Recorded{' '}
            {formatDateShort(conflict.created_at)}
          </p>
          <p className="muted conflict-page__revisions">
            Server revision {conflict.server_revision ?? '—'} · This device's
            edit based on{' '}
            {conflict.base_revision !== null
              ? `revision ${conflict.base_revision}`
              : 'a new record'}
          </p>
        </div>
      </header>

      {stale ? (
        <div className="alert" role="alert">
          <p>{stale.detail}</p>
          <p className="muted">
            Current server version:{' '}
            {stale.deleted
              ? 'deleted'
              : stale.record
                ? recordSummary(conflict, stale.record, units)
                : 'record'}{' '}
            {stale.revision !== null
              ? `(revision ${stale.revision})`
              : ''}
          </p>
        </div>
      ) : null}

      {error ? (
        <div className="alert" role="alert">
          {error}
        </div>
      ) : null}

      <section
        className="conflict-page__review"
        aria-labelledby="conflict-comparison"
      >
        <h2 id="conflict-comparison">Compare versions</h2>
        {diff.serverDeleted || diff.localDeleted ? (
          <div className="conflict-diff conflict-diff--sides">
            <SideColumn
              title="Server version"
              side="server"
              diff={diff}
              deleted={diff.serverDeleted}
            />
            <SideColumn
              title="This device"
              side="local"
              diff={diff}
              deleted={diff.localDeleted}
            />
          </div>
        ) : (
          <div className="conflict-diff">
            <table className="conflict-diff__table">
              <caption className="visually-hidden">
                Field comparison of the server and device versions
              </caption>
              <thead>
                <tr>
                  <th scope="col">Field</th>
                  <th scope="col">Server version</th>
                  <th scope="col">This device</th>
                </tr>
              </thead>
              <tbody>
                {diff.fields.map((field) => (
                  <tr
                    key={field.key}
                    className={
                      field.changed
                        ? 'conflict-diff__row--changed'
                        : undefined
                    }
                  >
                    <th scope="row">
                      <span>{field.label}</span>
                      {field.changed ? (
                        <span className="conflict-diff__changed">Changed</span>
                      ) : null}
                    </th>
                    <td
                      className={
                        field.multiline
                          ? 'conflict-diff__multiline'
                          : undefined
                      }
                    >
                      <span className="conflict-diff__side-label">
                        Server version
                      </span>
                      {field.server}
                    </td>
                    <td
                      className={
                        field.multiline
                          ? 'conflict-diff__multiline'
                          : undefined
                      }
                    >
                      <span className="conflict-diff__side-label">
                        This device
                      </span>
                      {field.local}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="conflict-page__actions">
        {!online ? (
          <p className="muted" role="status">
            You are offline. Reconnect to resolve this conflict.
          </p>
        ) : null}
        <div className="conflict-page__buttons">
          <button
            type="button"
            className="button button--ghost"
            onClick={() => openChoice('server')}
            disabled={!online || resolving}
          >
            Keep server version
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() => openChoice('local')}
            disabled={!online || resolving}
          >
            Keep this device's version
          </button>
        </div>
      </footer>

      <ConfirmDialog
        open={choice !== null}
        title={copy?.title ?? ''}
        message={copy?.message ?? ''}
        confirmLabel={choice === 'server' ? 'Keep server' : 'Keep this device'}
        busy={resolving}
        onConfirm={() => void confirmResolution()}
        onCancel={() => {
          if (!resolving) {
            setChoice(null)
          }
        }}
      />
    </section>
  )
}
