import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'

import { errorMessage } from '../api/client'
import {
  useAllAttachments,
  useDeleteAttachment,
  useVehicles,
} from '../api/queries'
import { AttachmentThumbnail } from '../attachments/AttachmentThumbnail'
import { AttachmentViewer } from '../attachments/AttachmentViewer'
import { attachmentStatusLabel } from '../attachments/status'
import {
  ATTACHMENT_KINDS,
} from '../attachments/constants'
import { formatBytes } from '../attachments/storage'
import { BackLink } from '../components/BackLink'
import { isLocalWorkspace } from '../local/workspace'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorState, LoadingState } from '../components/PageState'
import { cleanupOrphanAttachments } from '../data/attachments'
import { formatDateShort } from '../dates'
import type {
  AttachmentEntityType,
  AttachmentKind,
  LocalAttachment,
} from '../local/types'

const ENTITY_LABELS: Record<AttachmentEntityType, string> = {
  vehicle: 'Vehicle',
  fill_up: 'Fill-up',
  maintenance: 'Maintenance',
}

function recordPath(attachment: LocalAttachment): string {
  return `/vehicles/${attachment.vehicle_id}?log=${
    attachment.entity_type === 'maintenance' ? 'maintenance' : 'fuel'
  }`
}

/** Every attachment across the fleet, with filters and parent links. */
export function RecordsPage() {
  const queryClient = useQueryClient()
  const attachmentsQuery = useAllAttachments()
  const vehiclesQuery = useVehicles('all')
  const deleteAttachment = useDeleteAttachment()

  const [search, setSearch] = useState('')
  const [vehicleId, setVehicleId] = useState('all')
  const [kind, setKind] = useState<'all' | AttachmentKind>('all')
  const [entityType, setEntityType] = useState<'all' | AttachmentEntityType>(
    'all',
  )
  const [viewer, setViewer] = useState<LocalAttachment | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<LocalAttachment | null>(null)

  useEffect(() => {
    void cleanupOrphanAttachments().then((removed) => {
      if (removed > 0) {
        void queryClient.invalidateQueries({ queryKey: ['attachments'] })
      }
    })
  }, [queryClient])

  const vehicles = vehiclesQuery.data ?? []
  const vehicleNames = useMemo(
    () =>
      new Map(
        (vehiclesQuery.data ?? []).map((vehicle) => [
          vehicle.id,
          vehicle.name,
        ]),
      ),
    [vehiclesQuery.data],
  )

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (attachmentsQuery.data ?? []).filter((attachment) => {
      if (vehicleId !== 'all' && attachment.vehicle_id !== vehicleId) {
        return false
      }
      if (kind !== 'all' && attachment.kind !== kind) {
        return false
      }
      if (
        entityType !== 'all' &&
        attachment.entity_type !== entityType
      ) {
        return false
      }
      if (needle) {
        const haystack = `${attachment.caption ?? ''} ${attachment.filename} ${
          vehicleNames.get(attachment.vehicle_id) ?? ''
        }`.toLowerCase()
        if (!haystack.includes(needle)) {
          return false
        }
      }
      return true
    })
  }, [
    attachmentsQuery.data,
    vehicleId,
    kind,
    entityType,
    search,
    vehicleNames,
  ])

  const confirmDelete = async () => {
    if (!deleteTarget) {
      return
    }
    try {
      await deleteAttachment.mutateAsync(deleteTarget.id)
      if (viewer?.id === deleteTarget.id) {
        setViewer(null)
      }
      setDeleteTarget(null)
    } catch {
      // Keep the row; the user can retry.
    }
  }

  if (attachmentsQuery.isPending || vehiclesQuery.isPending) {
    return <LoadingState label="Reading records…" />
  }

  if (attachmentsQuery.isError || vehiclesQuery.isError) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/settings">← Back</BackLink>
        </p>
        <ErrorState
          message={errorMessage(
            attachmentsQuery.error ?? vehiclesQuery.error,
          )}
          onRetry={() => {
            void attachmentsQuery.refetch()
            void vehiclesQuery.refetch()
          }}
        />
      </section>
    )
  }

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to="/settings">← Back</BackLink>
      </p>

      <header className="page-header" data-walkthrough="records-header">
        <div>
          <p className="eyebrow">Records</p>
          <h1>All records</h1>
          <p className="subtitle">
            {isLocalWorkspace()
              ? 'Every attachment on this device, across all vehicles.'
              : 'Every attachment on this device and in your account, across all vehicles.'}
          </p>
        </div>
      </header>

      <div className="records-filters">
        <label className="field records-search">
          <span>Search</span>
          <input
            value={search}
            placeholder="Caption, filename, or vehicle"
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Vehicle</span>
          <select
            value={vehicleId}
            onChange={(event) => setVehicleId(event.target.value)}
          >
            <option value="all">All vehicles</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Kind</span>
          <select
            value={kind}
            onChange={(event) =>
              setKind(event.target.value as 'all' | AttachmentKind)
            }
          >
            <option value="all">All files</option>
            {ATTACHMENT_KINDS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Record</span>
          <select
            value={entityType}
            onChange={(event) =>
              setEntityType(
                event.target.value as 'all' | AttachmentEntityType,
              )
            }
          >
            <option value="all">All records</option>
            <option value="vehicle">Vehicle</option>
            <option value="fill_up">Fill-up</option>
            <option value="maintenance">Maintenance</option>
          </select>
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <h3>No records yet</h3>
          <p>
            Attach a photo or PDF to a fill-up, maintenance record, or vehicle
            and it will appear here.
          </p>
        </div>
      ) : (
        <ul className="attachment-list" aria-label="All records">
          {filtered.map((attachment) => (
            <li
              className="attachment-row records-row"
              key={attachment.id}
            >
              <button
                type="button"
                className="attachment-row__open"
                onClick={() => setViewer(attachment)}
              >
                <AttachmentThumbnail attachment={attachment} />
                <span className="attachment-row__text">
                  <span className="attachment-row__title">
                    {attachment.caption ?? attachment.filename}
                  </span>
                  <span className="muted">
                    {vehicleNames.get(attachment.vehicle_id) ?? 'Vehicle'} ·{' '}
                    {ENTITY_LABELS[attachment.entity_type]} ·{' '}
                    {attachment.kind} ·{' '}
                    {formatBytes(attachment.size_bytes)} ·{' '}
                    {formatDateShort(attachment.created_at)}
                    {attachmentStatusLabel(attachment)
                      ? ` · ${attachmentStatusLabel(attachment)}`
                      : ''}
                  </span>
                </span>
              </button>
              <Link
                className="button button--ghost button--sm"
                to={recordPath(attachment)}
                viewTransition
              >
                Open record
              </Link>
              <button
                type="button"
                className="button button--ghost button--sm"
                onClick={() => setDeleteTarget(attachment)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      <AttachmentViewer attachment={viewer} onClose={() => setViewer(null)} />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this attachment?"
        message="The file will be removed from this device. It cannot be undone."
        confirmLabel="Delete"
        destructive
        busy={deleteAttachment.isPending}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  )
}
