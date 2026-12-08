import { useState } from 'react'
import { Link } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useDeleteMaintenance, useMaintenance } from '../api/queries'
import type { MaintenanceRecord } from '../api/maintenance'
import type { Vehicle } from '../api/vehicles'
import { ConfirmDialog } from './ConfirmDialog'
import { ErrorState, LoadingState } from './PageState'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateOnly } from '../dates'
import { maintenanceTypeLabel } from '../maintenance-types'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

type Props = {
  vehicle: Vehicle
}

/** A vehicle's maintenance log with add, edit, and delete. */
export function MaintenanceList({ vehicle }: Props) {
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const query = useMaintenance(vehicle.id)
  const records = query.data ?? []
  const [pendingDelete, setPendingDelete] = useState<MaintenanceRecord | null>(null)
  const deleteMutation = useDeleteMaintenance(vehicle.id)

  const confirmDelete = () => {
    if (!pendingDelete) {
      return
    }
    deleteMutation.mutate(pendingDelete.id, {
      onSuccess: () => setPendingDelete(null),
    })
  }

  const ready = !query.isPending && !query.isError

  return (
    <div className="maintenance">
      <div className="maintenance__header">
        <h2>Service history</h2>
        {!vehicle.archived_at ? (
          <Link
            className="button button--primary"
            to={`/vehicles/${vehicle.id}/maintenance/new`}
            viewTransition
          >
            Add maintenance
          </Link>
        ) : null}
      </div>

      {deleteMutation.error ? (
        <div className="alert" role="alert">
          {errorMessage(deleteMutation.error)}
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

      {ready && records.length > 0 ? (
        <ul className="maintenance-list">
          {records.map((record) => (
            <li className="maintenance-row" key={record.id}>
              <span className="maintenance-row__type">
                {maintenanceTypeLabel(record.service_type)}
              </span>
              <span className="maintenance-row__meta">
                {formatDateOnly(record.performed_at)} ·{' '}
                {formatOdometer(record.odometer_km, units)}
                {record.vendor ? ` · ${record.vendor}` : ''}
              </span>
              <span className="maintenance-row__cost">
                {record.cost === null ? '—' : formatMoney(record.cost, symbol)}
              </span>
              {!vehicle.archived_at ? (
                <span className="maintenance-row__actions">
                  <Link
                    to={`/vehicles/${vehicle.id}/maintenance/${record.id}/edit`}
                    viewTransition
                  >
                    Edit
                  </Link>
                  <button type="button" onClick={() => setPendingDelete(record)}>
                    Delete
                  </button>
                </span>
              ) : null}
            </li>
          ))}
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
    </div>
  )
}
