import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import {
  archiveVehicle,
  deleteVehicle,
  getVehicle,
  restoreVehicle,
  type Vehicle,
} from '../api/vehicles'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { FillUpList } from '../components/FillUpList'
import { ErrorState, LoadingState } from '../components/PageState'
import { VehicleAvatar } from '../components/VehicleAvatar'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

type Dialog = 'archive' | 'delete' | null

export function VehicleDetailPage() {
  const { vehicleId } = useParams()
  const navigate = useNavigate()
  const { units } = useUnits()

  const [vehicle, setVehicle] = useState<Vehicle | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!vehicleId) {
      return
    }

    let active = true
    getVehicle(vehicleId)
      .then((data) => {
        if (!active) {
          return
        }
        setVehicle(data)
        setStatus('ready')
      })
      .catch((loadError) => {
        if (!active) {
          return
        }
        setError(errorMessage(loadError))
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [vehicleId])

  const run = async (action: () => Promise<Vehicle>) => {
    setBusy(true)
    setError('')
    try {
      setVehicle(await action())
      setDialog(null)
    } catch (actionError) {
      setError(errorMessage(actionError))
    } finally {
      setBusy(false)
    }
  }

  const confirmArchive = () => {
    if (!vehicle) {
      return
    }
    void run(() => archiveVehicle(vehicle.id))
  }

  const restore = () => {
    if (!vehicle) {
      return
    }
    void run(() => restoreVehicle(vehicle.id))
  }

  const confirmDelete = async () => {
    if (!vehicle) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await deleteVehicle(vehicle.id)
      navigate('/vehicles', { replace: true })
    } catch (deleteError) {
      setError(errorMessage(deleteError))
      setBusy(false)
    }
  }

  if (!vehicleId) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <Link to="/vehicles">← Vehicles</Link>
        </p>
        <ErrorState message="Vehicle not found." />
      </section>
    )
  }

  if (status === 'loading') {
    return <LoadingState label="Loading vehicle…" />
  }

  if (status === 'error' || !vehicle) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <Link to="/vehicles">← Vehicles</Link>
        </p>
        <ErrorState message={error} />
      </section>
    )
  }

  return (
    <section className="page">
      <p className="breadcrumb">
        <Link to="/vehicles">← Vehicles</Link>
      </p>

      {error ? (
        <div className="alert" role="alert">
          {error}
        </div>
      ) : null}

      <header className="detail-header">
        <VehicleAvatar vehicle={vehicle} size="lg" />
        <div>
          <h1>{vehicle.name}</h1>
          <p className="subtitle">
            {vehicle.make} {vehicle.model} · {vehicle.year}
          </p>
          {vehicle.archived_at ? <span className="badge">Archived</span> : null}
        </div>
        <div className="detail-actions">
          <Link className="button button--ghost" to={`/vehicles/${vehicle.id}/edit`}>
            Edit
          </Link>
          {vehicle.archived_at ? (
            <>
              <button
                type="button"
                className="button button--ghost"
                onClick={restore}
                disabled={busy}
              >
                Restore
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={() => setDialog('delete')}
                disabled={busy}
              >
                Delete permanently
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button button--ghost"
              onClick={() => setDialog('archive')}
              disabled={busy}
            >
              Archive
            </button>
          )}
        </div>
      </header>

      <dl className="detail-grid">
        <div>
          <dt>License plate</dt>
          <dd>
            {vehicle.license_plate ? (
              <span className="plate">{vehicle.license_plate}</span>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt>Starting odometer</dt>
          <dd className="readout">
            {formatOdometer(vehicle.starting_odometer_km, units)}
          </dd>
        </div>
        <div className="detail-grid__wide">
          <dt>Notes</dt>
          <dd>{vehicle.notes ?? '—'}</dd>
        </div>
      </dl>

      <FillUpList vehicle={vehicle} />

      <ConfirmDialog
        open={dialog === 'archive'}
        title={`Archive ${vehicle.name}?`}
        message="The vehicle will be hidden from the active list. You can restore it from the archived list."
        confirmLabel="Archive"
        busy={busy}
        onConfirm={confirmArchive}
        onCancel={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title={`Permanently delete ${vehicle.name}?`}
        message="Its fill-ups, maintenance records, and trips will also be permanently deleted. This cannot be undone."
        confirmLabel="Delete permanently"
        busy={busy}
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDialog(null)}
      />
    </section>
  )
}
