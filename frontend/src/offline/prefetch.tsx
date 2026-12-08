import { useEffect } from 'react'

import { listFillUps } from '../api/fill-ups'
import { getVehicle, listVehicles } from '../api/vehicles'
import { listMaintenance } from '../api/maintenance'
import { listReminders } from '../api/reminders'
import { queryKeys } from '../api/queries'
import { queryClient } from '../query-client'
import { useOnline } from './connectivity'

/**
 * Warms the cache with every active vehicle and its fill-ups so the app is
 * fully usable offline after a brief online moment. Runs on startup and again
 * whenever the device comes back online.
 */
export function DataPrefetch() {
  const online = useOnline()

  useEffect(() => {
    if (!online) {
      return
    }
    let cancelled = false
    const prefetch = async () => {
      try {
        const vehicles = await queryClient.query({
          queryKey: queryKeys.vehicles.list('active'),
          queryFn: () => listVehicles('active'),
        })
        if (cancelled) {
          return
        }
        await Promise.all(
          vehicles.flatMap((vehicle) => [
            queryClient.query({
              queryKey: queryKeys.vehicles.detail(vehicle.id),
              queryFn: () => getVehicle(vehicle.id),
            }),
            queryClient.query({
              queryKey: queryKeys.fillUps.list(vehicle.id),
              queryFn: () => listFillUps(vehicle.id),
            }),
            queryClient.query({
              queryKey: queryKeys.maintenance.list(vehicle.id),
              queryFn: () => listMaintenance(vehicle.id),
            }),
            queryClient.query({
              queryKey: queryKeys.reminders.list(vehicle.id),
              queryFn: () => listReminders(vehicle.id),
            }),
          ]),
        )
      } catch {
        // Offline or server error; the next online signal will retry.
      }
    }
    void prefetch()
    return () => {
      cancelled = true
    }
  }, [online])

  return null
}
