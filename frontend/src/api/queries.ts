import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'

import type {
  Vehicle,
  VehicleInput,
  VehicleStatus,
  VehicleUpdate,
} from './vehicles'
import type { FillUpInput, FillUpUpdate } from './fill-ups'
import type { MaintenanceInput, MaintenanceUpdate } from './maintenance'
import type { ReminderInput, ReminderUpdate } from './reminders'
import { ApiError } from './client'
import * as attachmentRepo from '../data/attachments'
import * as repo from '../data/repository'

export const queryKeys = {
  vehicles: {
    all: ['vehicles'] as const,
    lists: ['vehicles', 'list'] as const,
    list: (status: VehicleStatus) => ['vehicles', 'list', status] as const,
    detail: (id: string) => ['vehicles', 'detail', id] as const,
  },
  fillUps: {
    all: ['fill-ups'] as const,
    list: (vehicleId: string, includeQuarantined = false) =>
      [
        'fill-ups',
        'list',
        vehicleId,
        includeQuarantined ? 'all' : 'active',
      ] as const,
  },
  maintenance: {
    all: ['maintenance'] as const,
    list: (vehicleId: string) => ['maintenance', 'list', vehicleId] as const,
  },
  reminders: {
    all: ['reminders'] as const,
    list: (vehicleId: string) => ['reminders', 'list', vehicleId] as const,
  },
  attachments: {
    all: ['attachments'] as const,
    vehicle: (vehicleId: string) =>
      ['attachments', 'vehicle', vehicleId] as const,
  },
}

export function useVehicles(status: VehicleStatus = 'active') {
  return useQuery({
    queryKey: queryKeys.vehicles.list(status),
    queryFn: () => repo.listVehicles(status),
  })
}

export function useVehicle(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.vehicles.detail(id ?? ''),
    queryFn: () => repo.getVehicle(id ?? ''),
    enabled: Boolean(id),
  })
}

export function useFillUps(
  vehicleId: string | undefined,
  options: { includeQuarantined?: boolean } = {},
) {
  const includeQuarantined = options.includeQuarantined ?? false
  return useQuery({
    queryKey: queryKeys.fillUps.list(vehicleId ?? '', includeQuarantined),
    queryFn: () =>
      repo.listFillUps(vehicleId ?? '', { includeQuarantined }),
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
      queryFn: () => repo.listFillUps(vehicle.id),
    })),
  })
  const maintenanceQueries = useQueries({
    queries: vehicles.map((vehicle) => ({
      queryKey: queryKeys.maintenance.list(vehicle.id),
      queryFn: () => repo.listMaintenance(vehicle.id),
    })),
  })
  const reminderQueries = useQueries({
    queries: vehicles.map((vehicle) => ({
      queryKey: queryKeys.reminders.list(vehicle.id),
      queryFn: () => repo.listReminders(vehicle.id),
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
    mutationFn: (input: VehicleInput) => repo.createVehicle(input),
    onSuccess: async () => {
      await invalidateVehicleLists(queryClient)
    },
  })
}

export function useUpdateVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: VehicleUpdate) => repo.updateVehicle(vehicleId, input),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
      await invalidateVehicleLists(queryClient)
    },
  })
}

export function useArchiveVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => repo.archiveVehicle(vehicleId),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
      await invalidateVehicleLists(queryClient)
    },
  })
}

export function useRestoreVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => repo.restoreVehicle(vehicleId),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
      await invalidateVehicleLists(queryClient)
    },
  })
}

export function useDeleteVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      try {
        await repo.deleteVehicle(vehicleId)
      } catch (error) {
        if (!isNotFound(error)) {
          throw error
        }
      }
    },
    onSuccess: async () => {
      for (const status of ['active', 'archived'] as const) {
        queryClient.setQueryData<Vehicle[]>(
          queryKeys.vehicles.list(status),
          (previous = []) =>
            previous.filter((vehicle) => vehicle.id !== vehicleId),
        )
      }
      await invalidateVehicleLists(queryClient)
      await invalidateFillUps(queryClient)
      await queryClient.invalidateQueries({ queryKey: queryKeys.maintenance.all })
      await queryClient.invalidateQueries({ queryKey: queryKeys.reminders.all })
      await invalidateAttachments(queryClient)
    },
  })
}

export function useCreateFillUp(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: FillUpInput) => repo.createFillUp(vehicleId, input),
    onSuccess: async () => {
      await invalidateFillUps(queryClient)
    },
  })
}

export function useUpdateFillUp(vehicleId: string, fillUpId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: FillUpUpdate) => {
      try {
        return await repo.updateFillUp(vehicleId, fillUpId, input)
      } catch (error) {
        if (isNotFound(error)) {
          await invalidateFillUps(queryClient)
          throw goneMessage('fill-up')
        }
        throw error
      }
    },
    onSuccess: async () => {
      await invalidateFillUps(queryClient)
    },
  })
}

export function useDeleteFillUp(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (fillUpId: string) => {
      try {
        await repo.deleteFillUp(vehicleId, fillUpId)
      } catch (error) {
        if (!isNotFound(error)) {
          throw error
        }
      }
    },
    onSuccess: async () => {
      await invalidateFillUps(queryClient)
      await invalidateAttachments(queryClient)
    },
  })
}

export function useMaintenance(vehicleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.maintenance.list(vehicleId ?? ''),
    queryFn: () => repo.listMaintenance(vehicleId ?? ''),
    enabled: Boolean(vehicleId),
  })
}

function invalidateMaintenance(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.maintenance.all })
}

export function useCreateMaintenance(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: MaintenanceInput) =>
      repo.createMaintenance(vehicleId, input),
    onSuccess: async () => {
      await invalidateMaintenance(queryClient)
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
      try {
        return await repo.updateMaintenance(vehicleId, recordId, input)
      } catch (error) {
        if (isNotFound(error)) {
          await invalidateMaintenance(queryClient)
          throw goneMessage('maintenance record')
        }
        throw error
      }
    },
    onSuccess: async () => {
      await invalidateMaintenance(queryClient)
    },
  })
}

export function useDeleteMaintenance(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (recordId: string) => {
      try {
        await repo.deleteMaintenance(vehicleId, recordId)
      } catch (error) {
        if (!isNotFound(error)) {
          throw error
        }
      }
    },
    onSuccess: async () => {
      await invalidateMaintenance(queryClient)
      await invalidateAttachments(queryClient)
    },
  })
}

export function useReminders(vehicleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.reminders.list(vehicleId ?? ''),
    queryFn: () => repo.listReminders(vehicleId ?? ''),
    enabled: Boolean(vehicleId),
  })
}

function invalidateReminders(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.reminders.all })
}

export function useCreateReminder(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ReminderInput) =>
      repo.createReminder(vehicleId, input),
    onSuccess: async () => {
      await invalidateReminders(queryClient)
    },
  })
}

export function useUpdateReminder(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      reminderId,
      input,
    }: {
      reminderId: string
      input: ReminderUpdate
    }) => repo.updateReminder(vehicleId, reminderId, input),
    onSuccess: async () => {
      await invalidateReminders(queryClient)
    },
  })
}

export function useDeleteReminder(vehicleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (reminderId: string) => {
      try {
        await repo.deleteReminder(vehicleId, reminderId)
      } catch (error) {
        if (!isNotFound(error)) {
          throw error
        }
      }
    },
    onSuccess: async () => {
      await invalidateReminders(queryClient)
    },
  })
}

/* -------------------------------------------------------------------------- */
/* Attachments (device-only, stage 1)                                         */
/* -------------------------------------------------------------------------- */

function invalidateAttachments(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.attachments.all })
}

export function useVehicleAttachments(vehicleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.attachments.vehicle(vehicleId ?? ''),
    queryFn: () => attachmentRepo.listAttachmentsForVehicle(vehicleId ?? ''),
    enabled: Boolean(vehicleId),
  })
}

export function useAllAttachments() {
  return useQuery({
    queryKey: queryKeys.attachments.all,
    queryFn: () => attachmentRepo.listAttachments(),
  })
}

export function useSaveAttachment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof attachmentRepo.saveAttachment>[0]) =>
      attachmentRepo.saveAttachment(input),
    onSuccess: async () => {
      await invalidateAttachments(queryClient)
    },
  })
}

export function useDeleteAttachment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => attachmentRepo.deleteAttachment(id),
    onSuccess: async () => {
      await invalidateAttachments(queryClient)
    },
  })
}
