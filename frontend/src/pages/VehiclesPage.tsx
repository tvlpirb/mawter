import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { listVehicles, type Vehicle } from '../api/vehicles'
import { ErrorState, LoadingState } from '../components/PageState'
import { VehicleAvatar } from '../components/VehicleAvatar'
import { formatDate } from '../dates'

type Filter = 'active' | 'archived'

export function VehiclesPage() {
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice
  const [filter, setFilter] = useState<Filter>('active')
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    listVehicles(filter)
      .then((data) => {
        if (!active) {
          return
        }
        setVehicles(data)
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
  }, [filter, reloadKey])

  const changeFilter = (next: Filter) => {
    if (next === filter) {
      return
    }
    setStatus('loading')
    setFilter(next)
  }

  const retry = () => {
    setStatus('loading')
    setReloadKey((key) => key + 1)
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Garage</p>
          <h1>Vehicles</h1>
        </div>
        <Link className="button button--primary" to="/vehicles/new">
          Add vehicle
        </Link>
      </header>

      {notice ? (
        <div className="alert" role="status">
          {notice}
        </div>
      ) : null}

      <div className="segmented" role="tablist" aria-label="Vehicle lists">
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'active'}
          className={`segmented__item${filter === 'active' ? ' segmented__item--active' : ''}`}
          onClick={() => changeFilter('active')}
        >
          Active
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'archived'}
          className={`segmented__item${filter === 'archived' ? ' segmented__item--active' : ''}`}
          onClick={() => changeFilter('archived')}
        >
          Archived
        </button>
      </div>

      {status === 'loading' ? (
        <LoadingState label="Loading vehicles…" />
      ) : null}

      {status === 'error' ? (
        <ErrorState message={error} onRetry={retry} />
      ) : null}

      {status === 'ready' && vehicles.length === 0 ? (
        <div className="empty-state">
          <h2>{filter === 'active' ? 'No vehicles yet' : 'No archived vehicles'}</h2>
          <p>
            {filter === 'active'
              ? 'Add your first vehicle to start logging.'
              : 'Vehicles you archive will appear here.'}
          </p>
          {filter === 'active' ? (
            <Link className="button button--primary" to="/vehicles/new">
              Add your first vehicle
            </Link>
          ) : null}
        </div>
      ) : null}

      {status === 'ready' && vehicles.length > 0 ? (
        <ul className="vehicle-list">
          {vehicles.map((vehicle) => (
            <li key={vehicle.id}>
              <Link className="vehicle-row" to={`/vehicles/${vehicle.id}`}>
                <VehicleAvatar vehicle={vehicle} />
                <span className="vehicle-row__text">
                  <span className="vehicle-row__name">{vehicle.name}</span>
                  <span className="vehicle-row__detail">
                    {vehicle.make} {vehicle.model} · {vehicle.year}
                    {vehicle.license_plate ? (
                      <>
                        {' · '}
                        <span className="plate plate--inline">
                          {vehicle.license_plate}
                        </span>
                      </>
                    ) : null}
                  </span>
                </span>
                {vehicle.archived_at ? (
                  <span className="badge">
                    Archived {formatDate(vehicle.archived_at)}
                  </span>
                ) : null}
                <span className="vehicle-row__chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
