import type { Vehicle } from '../api/vehicles'
import { colorFromId, initialsFromName } from '../vehicle-avatar'

type Props = {
  vehicle: Pick<Vehicle, 'id' | 'name'>
  size?: 'sm' | 'md' | 'lg'
}

/** A generated initials avatar; no image is uploaded or stored. */
export function VehicleAvatar({ vehicle, size = 'md' }: Props) {
  return (
    <span
      className={`avatar avatar--${size}`}
      style={{ backgroundColor: colorFromId(vehicle.id) }}
      aria-hidden="true"
    >
      {initialsFromName(vehicle.name)}
    </span>
  )
}
