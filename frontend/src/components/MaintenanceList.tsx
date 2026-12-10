import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { errorMessage } from '../api/client'
import {
  useDeleteMaintenance,
  useMaintenance,
  useVehicleAttachments,
} from '../api/queries'
import { AttachmentsDialog } from '../attachments/AttachmentsDialog'
import type { MaintenanceRecord } from '../api/maintenance'
import type { Vehicle } from '../api/vehicles'
import { ConfirmDialog } from './ConfirmDialog'
import { ErrorState, LoadingState } from './PageState'
import { ServiceIcon } from './ServiceIcon'
import { SwipeRow } from './SwipeRow'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateOnly } from '../dates'
import { maintenanceTypeLabel, recordServiceTypes } from '../maintenance-types'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

type Props = {
  vehicle: Vehicle
}

/** A vehicle's maintenance log with add, edit, delete, and bulk delete. */
export function MaintenanceList({ vehicle }: Props) {
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const navigate = useNavigate()
  const query = useMaintenance(vehicle.id)
  const records = query.data ?? []
  const deleteMutation = useDeleteMaintenance(vehicle.id)
  const attachmentsQuery = useVehicleAttachments(vehicle.id)
  const [attachmentTarget, setAttachmentTarget] =
    useState<MaintenanceRecord | null>(null)
  const attachmentCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const attachment of attachmentsQuery.data ?? []) {
      const key = `${attachment.entity_type}:${attachment.entity_id}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }, [attachmentsQuery.data])

  const [pendingDelete, setPendingDelete] = useState<MaintenanceRecord | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkConfirm, setBulkConfirm] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkError, setBulkError] = useState('')
  const [search, setSearch] = useState('')

  const confirmDelete = () => {
    if (!pendingDelete) {
      return
    }
    deleteMutation.mutate(pendingDelete.id, {
      onSuccess: () => setPendingDelete(null),
    })
  }

  const startSelecting = () => {
    setSelecting(true)
    setSelectedIds(new Set())
    setBulkError('')
  }

  const cancelSelecting = () => {
    setSelecting(false)
    setSelectedIds(new Set())
    setBulkConfirm(false)
  }

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const needle = search.trim().toLowerCase()
  const filtered = needle
    ? records.filter(
        (record) =>
          recordServiceTypes(record).some((type) =>
            maintenanceTypeLabel(type).toLowerCase().includes(needle),
          ) ||
          (record.vendor ?? '').toLowerCase().includes(needle) ||
          (record.notes ?? '').toLowerCase().includes(needle) ||
          record.performed_at.includes(needle) ||
          (record.items ?? []).some((item) =>
            item.name.toLowerCase().includes(needle),
          ),
      )
    : records

  const allSelected =
    filtered.length > 0 &&
    filtered.every((record) => selectedIds.has(record.id))

  const toggleAll = () => {
    setSelectedIds(
      allSelected ? new Set() : new Set(filtered.map((record) => record.id)),
    )
  }

  const confirmBulkDelete = async () => {
    const ids = Array.from(selectedIds)
    setBulkBusy(true)
    setBulkError('')
    let failures = 0
    for (const id of ids) {
      try {
        await deleteMutation.mutateAsync(id)
      } catch {
        failures += 1
      }
    }
    setBulkBusy(false)
    setBulkConfirm(false)
    if (failures > 0) {
      setBulkError(`${failures} record(s) could not be deleted.`)
      return
    }
    cancelSelecting()
  }

  const ready = !query.isPending && !query.isError

  return (
    <div className="maintenance">
      <div className="maintenance__header">
        <h2>Service history</h2>
        {!vehicle.archived_at ? (
          <span className="maintenance__header-actions">
            {!selecting && ready && records.length > 0 ? (
              <button
                type="button"
                className="button button--ghost button--sm"
                onClick={startSelecting}
              >
                Select
              </button>
            ) : null}
            {!selecting ? (
              <Link
                className="button button--primary button--sm"
                to={`/vehicles/${vehicle.id}/maintenance/new`}
                viewTransition
              >
                Add maintenance
              </Link>
            ) : null}
          </span>
        ) : null}
      </div>

      {records.length > 0 ? (
        <div className="maintenance-search">
          <input
            type="search"
            aria-label="Search maintenance"
            placeholder="Search services, vendors, notes…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      ) : null}

      {selecting ? (
        <div className="maintenance-selection" role="region" aria-label="Selected records">
          <label className="maintenance-selection__all">
            <input type="checkbox" checked={allSelected} onChange={toggleAll} />
            Select all
          </label>
          <span className="maintenance-selection__count">
            {selectedIds.size} selected
          </span>
          <button
            type="button"
            className="button button--ghost button--sm"
            onClick={cancelSelecting}
            disabled={bulkBusy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="button button--danger button--sm"
            disabled={selectedIds.size === 0 || bulkBusy}
            onClick={() => setBulkConfirm(true)}
          >
            Delete
          </button>
        </div>
      ) : null}

      {deleteMutation.error || bulkError ? (
        <div className="alert" role="alert">
          {bulkError || errorMessage(deleteMutation.error)}
        </div>
      ) : null}

      {query.isPending ? <LoadingState label="Loading maintenance…" /> : null}

      {query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {ready && records.length === 0 ? (
        <div className="empty-state">
          <h3>No maintenance yet</h3>
          <p>
            {vehicle.archived_at
              ? 'This vehicle has no recorded maintenance.'
              : 'Log services to keep a history of what was done and what it cost.'}
          </p>
        </div>
      ) : null}

      {ready && records.length > 0 && filtered.length === 0 ? (
        <p className="muted">No records match your search.</p>
      ) : null}

      {ready && filtered.length > 0 ? (
        <ul className="maintenance-timeline">
          {filtered.map((record) => {
            const label = maintenanceTypeLabel(record.service_type)
            const historyPath = `/vehicles/${vehicle.id}/maintenance/service/${encodeURIComponent(record.service_type)}`
            const attachmentCount =
              attachmentCounts.get(`maintenance:${record.id}`) ?? 0
            return (
              <li className="maintenance-entry" key={record.id}>
                <span className="maintenance-entry__marker">
                  <ServiceIcon serviceType={record.service_type} />
                </span>
                <div className="maintenance-entry__content">
                  <SwipeRow
                    contentClassName="maintenance-entry__body"
                    actions={
                      vehicle.archived_at || selecting
                        ? []
                        : [
                            {
                              label: 'History',
                              tone: 'accent',
                              onSelect: () =>
                                navigate(historyPath, {
                                  viewTransition: true,
                                }),
                            },
                            {
                              label: 'Edit',
                              onSelect: () =>
                                navigate(
                                  `/vehicles/${vehicle.id}/maintenance/${record.id}/edit`,
                                  { viewTransition: true },
                                ),
                            },
                            {
                              label: 'Delete',
                              tone: 'danger',
                              onSelect: () => setPendingDelete(record),
                            },
                          ]
                    }
                  >
                  <div className="maintenance-entry__head">
                    {selecting ? (
                      <label className="maintenance-entry__check">
                        <input
                          type="checkbox"
                          aria-label={`Select ${label} on ${formatDateOnly(record.performed_at)}`}
                          checked={selectedIds.has(record.id)}
                          onChange={() => toggleSelected(record.id)}
                        />
                      </label>
                    ) : null}
                    {!selecting ? (
                      <Link
                        className="maintenance-entry__type maintenance-entry__type--link"
                        to={`/vehicles/${vehicle.id}/maintenance/service/${encodeURIComponent(record.service_type)}`}
                        viewTransition
                      >
                        {label}
                      </Link>
                    ) : (
                      <span className="maintenance-entry__type">{label}</span>
                    )}
                    {recordServiceTypes(record)
                      .filter((type) => type !== record.service_type)
                      .map((type) =>
                        selecting ? (
                          <span
                            className="maintenance-entry__also"
                            key={type}
                          >
                            + {maintenanceTypeLabel(type)}
                          </span>
                        ) : (
                          <Link
                            className="maintenance-entry__also"
                            key={type}
                            to={`/vehicles/${vehicle.id}/maintenance/service/${encodeURIComponent(type)}`}
                            viewTransition
                          >
                            + {maintenanceTypeLabel(type)}
                          </Link>
                        ),
                      )}
                    <span className="maintenance-entry__cost">
                      {record.cost === null
                        ? '—'
                        : formatMoney(record.cost, symbol)}
                    </span>
                  </div>
                  <span className="maintenance-entry__meta">
                    {formatDateOnly(record.performed_at)} ·{' '}
                    {formatOdometer(record.odometer_km, units)}
                    {record.vendor ? ` · ${record.vendor}` : ''}
                  </span>
                  {record.items?.length ? (
                    <ul className="maintenance-entry__items">
                      {record.items.map((item) => (
                        <li key={item.id}>
                          <span>{item.name}</span>
                          <span>{formatMoney(item.cost, symbol)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {!vehicle.archived_at && !selecting ? (
                    <span className="maintenance-entry__actions">
                      <button
                        type="button"
                        onClick={() => setAttachmentTarget(record)}
                      >
                        Files{attachmentCount > 0 ? ` (${attachmentCount})` : ''}
                      </button>
                      <Link
                        to={`/vehicles/${vehicle.id}/maintenance/service/${encodeURIComponent(record.service_type)}`}
                        viewTransition
                      >
                        History
                      </Link>
                      <Link
                        to={`/vehicles/${vehicle.id}/maintenance/${record.id}/edit`}
                        viewTransition
                      >
                        Edit
                      </Link>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(record)}
                      >
                        Delete
                      </button>
                    </span>
                  ) : null}
                  </SwipeRow>
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this maintenance record?"
        message="This service will be removed from the vehicle's history and totals."
        confirmLabel="Delete"
        busy={deleteMutation.isPending}
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        open={bulkConfirm}
        title={`Delete ${selectedIds.size} maintenance record${selectedIds.size === 1 ? '' : 's'}?`}
        message="These services will be removed from the vehicle's history and totals. This cannot be undone."
        confirmLabel={`Delete ${selectedIds.size}`}
        busy={bulkBusy}
        destructive
        onConfirm={() => void confirmBulkDelete()}
        onCancel={() => setBulkConfirm(false)}
      />

      <AttachmentsDialog
        open={attachmentTarget !== null}
        onClose={() => setAttachmentTarget(null)}
        vehicleId={vehicle.id}
        entityType="maintenance"
        entityId={attachmentTarget?.id ?? ''}
        entityLabel={
          attachmentTarget
            ? `${maintenanceTypeLabel(attachmentTarget.service_type)} · ${formatDateOnly(attachmentTarget.performed_at)}`
            : 'Maintenance record'
        }
        defaultKind="invoice"
        readOnly={Boolean(vehicle.archived_at)}
      />
    </div>
  )
}
