import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { listVehicles, type Vehicle } from '../api/vehicles'
import { ConnectivityBadge } from '../components/ConnectivityBadge'
import { VehicleAvatar } from '../components/VehicleAvatar'

export function HomePage() {
  const navigate = useNavigate()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [busy, setBusy] = useState(false)

  const openAddFillUp = async () => {
    setBusy(true)
    try {
      const active = await listVehicles('active')
      if (active.length === 0) {
        navigate('/vehicles/new')
      } else if (active.length === 1) {
        navigate(`/vehicles/${active[0].id}/fill-ups/new`)
      } else {
        setVehicles(active)
        setPickerOpen(true)
      }
    } catch {
      navigate('/vehicles/new')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="page home">
      <header className="home__header">
        <h1>drive-IQ</h1>
        <p className="subtitle">Car logger</p>
        <ConnectivityBadge />
      </header>

      <div className="card home__card">
        <h2>Vehicles</h2>
        <p>Add a vehicle to start logging fill-ups, maintenance, and trips.</p>
        <div>
          <Link className="button button--primary" to="/vehicles">
            Manage vehicles
          </Link>
        </div>
      </div>

      <button
        type="button"
        className="fab"
        aria-label="Add fill-up"
        aria-haspopup="menu"
        aria-expanded={pickerOpen}
        disabled={busy}
        onClick={() => {
          if (pickerOpen) {
            setPickerOpen(false)
          } else {
            void openAddFillUp()
          }
        }}
      >
        +
      </button>

      {pickerOpen ? (
        <>
          <button
            type="button"
            className="menu-backdrop"
            aria-label="Close vehicle picker"
            onClick={() => setPickerOpen(false)}
          />
          <div className="fab-menu" role="menu" aria-label="Choose a vehicle">
            <p className="fab-menu__title">Add fill-up for</p>
            {vehicles.map((vehicle) => (
              <Link
                key={vehicle.id}
                className="fab-menu__item"
                role="menuitem"
                to={`/vehicles/${vehicle.id}/fill-ups/new`}
                onClick={() => setPickerOpen(false)}
              >
                <VehicleAvatar vehicle={vehicle} size="sm" />
                {vehicle.name}
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </section>
  )
}
