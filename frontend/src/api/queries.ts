import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  archiveVehicle,
  createVehicle,
  deleteVehicle,
  getVehicle,
  listVehicles,
  restoreVehicle,
  updateVehicle,
  type Vehicle,
  type VehicleInput,
  type VehicleStatus,
  type VehicleUpdate,
} from './vehicles'
import {
  createReminder,
  deleteReminder,
  listReminders,
  updateReminder,
  type MaintenanceReminder,
  type ReminderInput,
  type ReminderUpdate,
} from './reminders'
import {
  createMaintenance,
  deleteMaintenance,
  listMaintenance,
  updateMaintenance,
  type MaintenanceInput,
  type MaintenanceRecord,
  type MaintenanceUpdate,
} from './maintenance'
import {
  createFillUp,
  deleteFillUp,
  listFillUps,
  updateFillUp,
  type FillUp,
  type FillUpInput,
  type FillUpUpdate,
} from './fill-ups'
import { ApiError } from './client'
import { isOnline } from '../offline/connectivity'
import { newId } from '../offline/id'
import { enqueueOp } from '../offline/queue'
import { todayISO } from '../dates'
import { orderedServiceTypes, recordServiceTypes } from '../maintenance-types'

export const queryKeys = {
  vehicles: {
    all: ['vehicles'] as const,
    lists: ['vehicles', 'list'] as const,
    list: (status: VehicleStatus) => ['vehicles', 'list', status] as const,
    detail: (id: string) => ['vehicles', 'detail', id] as const,
  },
  fillUps: {
    all: ['fill-ups'] as const,
    list: (vehicleId: string) => ['fill-ups', 'list', vehicleId] as const,
  },
  maintenance: {
    all: ['maintenance'] as const,
    list: (vehicleId: string) => ['maintenance', 'list', vehicleId] as const,
  },
  reminders: {
    all: ['reminders'] as const,
    list: (vehicleId: string) => ['reminders', 'list', vehicleId] as const,
  },
}

export function useVehicles(status: VehicleStatus = 'active') {
  return useQuery({
    queryKey: queryKeys.vehicles.list(status),
    queryFn: () => listVehicles(status),
  })
}

export function useVehicle(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.vehicles.detail(id ?? ''),
    queryFn: () => getVehicle(id ?? ''),
    enabled: Boolean(id),
  })
}

export function useFillUps(vehicleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.fillUps.list(vehicleId ?? ''),
    queryFn: () => listFillUps(vehicleId ?? ''),
    enabled: Boolean(vehicleId),
  })
}

/** Active vehicles paired with their logs, for fleet, activity, and search. */
export function useFleetData(status: VehicleStatus = 'active') {
  const vehiclesQuery = useVehicles(status)
  const vehicles = vehiclesQuery.data ?? []
  const fillUpsQueries = useQueries({
    queries: vehicles.map((vehicle) => ({
      queryKey: queryKeys.fillUps.list(vehicle.id),
      queryFn: () => listFillUps(vehicle.id),
    })),
  })
  const maintenanceQueries = useQueries({
    queries: vehicles.map((vehicle) => ({
      queryKey: queryKeys.maintenance.list(vehicle.id),
      queryFn: () => listMaintenance(vehicle.id),
    })),
  })
  const reminderQueries = useQueries({
    queries: vehicles.map((vehicle) => ({
      queryKey: queryKeys.reminders.list(vehicle.id),
      queryFn: () => listReminders(vehicle.id),
    })),
  })

  return {
    entries: vehicles.map((vehicle, index) => ({
      vehicle,
      fillUps: fillUpsQueries[index]?.data ?? [],
      maintenance: maintenanceQueries[index]?.data ?? [],
      reminders: reminderQueries[index]?.data ?? [],
    })),
    pending:
      vehiclesQuery.isPending ||
      fillUpsQueries.some((query) => query.isPending) ||
      maintenanceQueries.some((query) => query.isPending) ||
      reminderQueries.some((query) => query.isPending),
    error:
      vehiclesQuery.error ??
      fillUpsQueries.find((query) => query.error)?.error ??
      maintenanceQueries.find((query) => query.error)?.error ??
      reminderQueries.find((query) => query.error)?.error ??
      null,
  }
}

function invalidateVehicleLists(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.vehicles.lists })
}

function invalidateFillUps(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.fillUps.all })
}

function nowISO(): string {
  return new Date().toISOString()
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

function goneMessage(what: string): ApiError {
  return new ApiError(
    404,
    `This ${what} no longer exists. It may have been deleted on another device.`,
  )
}

export function useCreateVehicle() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: VehicleInput) => {
      const id = input.id ?? newId()
      const body: VehicleInput & { id: string } = { ...input, id }
      if (isOnline()) {
        const created = await createVehicle(body)
        await invalidateVehicleLists(queryClient)
        return created
      }
      const now = nowISO()
      const optimistic: Vehicle = {
        id,
        name: body.name,
        make: body.make,
        model: body.model,
        year: body.year,
        license_plate: body.license_plate ?? null,
        starting_odometer_km: body.starting_odometer_km ?? null,
        notes: body.notes ?? null,
        archived_at: null,
        created_at: now,
        updated_at: now,
      }
      queryClient.setQueryData<Vehicle[]>(queryKeys.vehicles.list('active'), (prev = []) => [
        optimistic,
        ...prev,
      ])
      await enqueueOp({ id, kind: 'create-vehicle', body })
      return optimistic
    },
  })
}

export function useUpdateVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: VehicleUpdate) => {
      if (isOnline()) {
        const updated = await updateVehicle(vehicleId, input)
        queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
        await invalidateVehicleLists(queryClient)
        return updated
      }
      const current = queryClient.getQueryData<Vehicle>(queryKeys.vehicles.detail(vehicleId))
      const optimistic: Vehicle | null = current
        ? { ...current, ...input, updated_at: nowISO() }
        : null
      if (optimistic) {
        queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), optimistic)
      }
      await enqueueOp({ id: newId(), kind: 'update-vehicle', vehicleId, body: input })
      return optimistic ?? { ...(current ?? ({} as Vehicle)), ...input }
    },
  })
}

export function useArchiveVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (isOnline()) {
        const updated = await archiveVehicle(vehicleId)
        queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
        await invalidateVehicleLists(queryClient)
        return updated
      }
      const current = queryClient.getQueryData<Vehicle>(queryKeys.vehicles.detail(vehicleId))
      if (current) {
        const optimistic: Vehicle = { ...current, archived_at: nowISO(), updated_at: nowISO() }
        queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), optimistic)
      }
      await enqueueOp({ id: newId(), kind: 'archive-vehicle', vehicleId })
      return current
    },
  })
}

export function useRestoreVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (isOnline()) {
        const updated = await restoreVehicle(vehicleId)
        queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
        await invalidateVehicleLists(queryClient)
        return updated
      }
      const current = queryClient.getQueryData<Vehicle>(queryKeys.vehicles.detail(vehicleId))
      if (current) {
        const optimistic: Vehicle = { ...current, archived_at: null, updated_at: nowISO() }
        queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), optimistic)
      }
      await enqueueOp({ id: newId(), kind: 'restore-vehicle', vehicleId })
      return current
    },
  })
}

export function useDeleteVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (isOnline()) {
        try {
          await deleteVehicle(vehicleId)
        } catch (error) {
          if (!isNotFound(error)) {
            throw error
          }
        }
        await invalidateVehicleLists(queryClient)
        await invalidateFillUps(queryClient)
        return
      }
      for (const status of ['active', 'archived'] as const) {
        queryClient.setQueryData<Vehicle[]>(queryKeys.vehicles.list(status), (prev = []) =>
          prev.filter((vehicle) => vehicle.id !== vehicleId),
        )
      }
      await enqueueOp({ id: newId(), kind: 'delete-vehicle', vehicleId })
    },
  })
}

export function useCreateFillUp(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: FillUpInput) => {
      const id = input.id ?? newId()
      const body: FillUpInput & { id: string } = { ...input, id }
      if (isOnline()) {
        const created = await createFillUp(vehicleId, body)
        await invalidateFillUps(queryClient)
        return created
      }
      const now = nowISO()
      const optimistic: FillUp = {
        id,
        vehicle_id: vehicleId,
        filled_at: body.filled_at,
        odometer_km: body.odometer_km,
        volume_l: body.volume_l,
        price_per_liter: body.price_per_liter,
        is_partial: body.is_partial,
        station: body.station ?? null,
        notes: body.notes ?? null,
        created_at: now,
        updated_at: now,
      }
      queryClient.setQueryData<FillUp[]>(queryKeys.fillUps.list(vehicleId), (prev = []) => [
        ...prev,
        optimistic,
      ])
      await enqueueOp({ id, kind: 'create-fill-up', vehicleId, body })
      return optimistic
    },
  })
}

export function useUpdateFillUp(vehicleId: string, fillUpId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: FillUpUpdate) => {
      if (isOnline()) {
        try {
          const updated = await updateFillUp(vehicleId, fillUpId, input)
          await invalidateFillUps(queryClient)
          return updated
        } catch (error) {
          if (isNotFound(error)) {
            await invalidateFillUps(queryClient)
            throw goneMessage('fill-up')
          }
          throw error
        }
      }
      queryClient.setQueryData<FillUp[]>(queryKeys.fillUps.list(vehicleId), (prev = []) =>
        prev.map((entry) =>
          entry.id === fillUpId ? { ...entry, ...input, updated_at: nowISO() } : entry,
        ),
      )
      await enqueueOp({ id: newId(), kind: 'update-fill-up', vehicleId, fillUpId, body: input })
      return null
    },
  })
}

export function useDeleteFillUp(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (fillUpId: string) => {
      if (isOnline()) {
        try {
          await deleteFillUp(vehicleId, fillUpId)
        } catch (error) {
          if (!isNotFound(error)) {
            throw error
          }
        }
        await invalidateFillUps(queryClient)
        return
      }
      queryClient.setQueryData<FillUp[]>(queryKeys.fillUps.list(vehicleId), (prev = []) =>
        prev.filter((entry) => entry.id !== fillUpId),
      )
      await enqueueOp({ id: newId(), kind: 'delete-fill-up', vehicleId, fillUpId })
    },
  })
}


export function useMaintenance(vehicleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.maintenance.list(vehicleId ?? ''),
    queryFn: () => listMaintenance(vehicleId ?? ''),
    enabled: Boolean(vehicleId),
  })
}

function invalidateMaintenance(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.maintenance.all })
}

export function useCreateMaintenance(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: MaintenanceInput) => {
      const id = input.id ?? newId()
      const body: MaintenanceInput & { id: string } = { ...input, id }
      if (isOnline()) {
        const created = await createMaintenance(vehicleId, body)
        await invalidateMaintenance(queryClient)
        return created
      }
      const now = nowISO()
      const optimistic: MaintenanceRecord = {
        id,
        vehicle_id: vehicleId,
        service_type: body.service_type,
        service_types: orderedServiceTypes(
          body.service_type,
          body.service_types,
        ),
        performed_at: body.performed_at,
        odometer_km: body.odometer_km,
        cost: body.cost,
        vendor: body.vendor,
        notes: body.notes,
        items: (body.items ?? []).map((item, index) => ({
          id: `${id}-item-${index}`,
          name: item.name,
          cost: item.cost,
        })),
        created_at: now,
        updated_at: now,
      }
      queryClient.setQueryData<MaintenanceRecord[]>(
        queryKeys.maintenance.list(vehicleId),
        (prev = []) => [optimistic, ...prev],
      )
      await enqueueOp({ id, kind: 'create-maintenance', vehicleId, body })
      return optimistic
    },
  })
}

export function useUpdateMaintenance(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      recordId,
      input,
    }: {
      recordId: string
      input: MaintenanceUpdate
    }) => {
      if (isOnline()) {
        try {
          const updated = await updateMaintenance(vehicleId, recordId, input)
          await invalidateMaintenance(queryClient)
          return updated
        } catch (error) {
          if (isNotFound(error)) {
            await invalidateMaintenance(queryClient)
            throw goneMessage('maintenance record')
          }
          throw error
        }
      }
      queryClient.setQueryData<MaintenanceRecord[]>(
        queryKeys.maintenance.list(vehicleId),
        (prev = []) =>
          prev.map((entry) =>
            entry.id === recordId
              ? {
                  ...entry,
                  ...input,
                  service_type: input.service_type ?? entry.service_type,
                  service_types: orderedServiceTypes(
                    input.service_type ?? entry.service_type,
                    input.service_types ?? recordServiceTypes(entry),
                  ),
                  items: input.items
                    ? input.items.map((item, index) => ({
                        id: `${entry.id}-item-${index}`,
                        name: item.name,
                        cost: item.cost,
                      }))
                    : entry.items,
                  updated_at: nowISO(),
                }
              : entry,
          ),
      )
      await enqueueOp({
        id: newId(),
        kind: 'update-maintenance',
        vehicleId,
        recordId,
        body: input,
      })
      return null
    },
  })
}

export function useDeleteMaintenance(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (recordId: string) => {
      if (isOnline()) {
        try {
          await deleteMaintenance(vehicleId, recordId)
        } catch (error) {
          if (!isNotFound(error)) {
            throw error
          }
        }
        await invalidateMaintenance(queryClient)
        return
      }
      queryClient.setQueryData<MaintenanceRecord[]>(
        queryKeys.maintenance.list(vehicleId),
        (prev = []) => prev.filter((entry) => entry.id !== recordId),
      )
      await enqueueOp({
        id: newId(),
        kind: 'delete-maintenance',
        vehicleId,
        recordId,
      })
    },
  })
}


export function useReminders(vehicleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.reminders.list(vehicleId ?? ''),
    queryFn: () => listReminders(vehicleId ?? ''),
    enabled: Boolean(vehicleId),
  })
}

function invalidateReminders(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.reminders.all })
}

export function useCreateReminder(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: ReminderInput) => {
      const id = input.id ?? newId()
      const body: ReminderInput & { id: string } = { ...input, id }
      if (isOnline()) {
        const created = await createReminder(vehicleId, body)
        await invalidateReminders(queryClient)
        return created
      }
      const now = nowISO()
      const optimistic: MaintenanceReminder = {
        id,
        vehicle_id: vehicleId,
        service_type: body.service_type,
        interval_days: body.interval_days,
        interval_km: body.interval_km,
        due_on: body.due_on ?? null,
        baseline_at: body.baseline_at ?? todayISO(),
        baseline_odometer_km: body.baseline_odometer_km ?? null,
        created_at: now,
        updated_at: now,
      }
      queryClient.setQueryData<MaintenanceReminder[]>(
        queryKeys.reminders.list(vehicleId),
        (prev = []) => [...prev, optimistic],
      )
      await enqueueOp({ id, kind: 'create-reminder', vehicleId, body })
      return optimistic
    },
  })
}

export function useUpdateReminder(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      reminderId,
      input,
    }: {
      reminderId: string
      input: ReminderUpdate
    }) => {
      if (isOnline()) {
        const updated = await updateReminder(vehicleId, reminderId, input)
        await invalidateReminders(queryClient)
        return updated
      }
      queryClient.setQueryData<MaintenanceReminder[]>(
        queryKeys.reminders.list(vehicleId),
        (prev = []) =>
          prev.map((entry) =>
            entry.id === reminderId
              ? {
                  ...entry,
                  ...input,
                  baseline_at: input.baseline_at ?? entry.baseline_at,
                  updated_at: nowISO(),
                }
              : entry,
          ),
      )
      await enqueueOp({
        id: newId(),
        kind: 'update-reminder',
        vehicleId,
        reminderId,
        body: input,
      })
      return null
    },
  })
}

export function useDeleteReminder(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (reminderId: string) => {
      if (isOnline()) {
        try {
          await deleteReminder(vehicleId, reminderId)
        } catch (error) {
          if (!isNotFound(error)) {
            throw error
          }
        }
        await invalidateReminders(queryClient)
        return
      }
      queryClient.setQueryData<MaintenanceReminder[]>(
        queryKeys.reminders.list(vehicleId),
        (prev = []) => prev.filter((entry) => entry.id !== reminderId),
      )
      await enqueueOp({
        id: newId(),
        kind: 'delete-reminder',
        vehicleId,
        reminderId,
      })
    },
  })
}
