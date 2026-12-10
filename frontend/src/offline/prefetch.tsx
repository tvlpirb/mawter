import { useEffect } from 'react'

import { queryKeys } from '../api/queries'
import { getCurrentUserId } from '../auth/session'
import {
  getVehicle,
  listFillUps,
  listMaintenance,
  listReminders,
  listVehicles,
} from '../data/repository'
import { isLocalWorkspace } from '../local/workspace'
import { queryClient } from '../query-client'
import { useOnline } from './connectivity'

/**
 * Warms the read layer with every active vehicle and its logs so the app is
 * fully usable offline after a brief online moment. Runs on startup and again
 * whenever the device comes back online. Local workspaces already read from
 * IndexedDB, so they skip this entirely and never call the API. Signed-in
 * accounts also skip it: the sync engine's bootstrap pull owns the first read,
 * and the prefetch would race it.
 */
export function DataPrefetch() {
  const online = useOnline()

  useEffect(() => {
    if (!online || isLocalWorkspace() || getCurrentUserId()) {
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
