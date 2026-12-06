import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  archiveVehicle,
  createVehicle,
  deleteVehicle,
  getVehicle,
  listVehicles,
  restoreVehicle,
  updateVehicle,
  type VehicleInput,
  type VehicleStatus,
  type VehicleUpdate,
} from './vehicles'
import {
  createFillUp,
  deleteFillUp,
  listFillUps,
  updateFillUp,
  type FillUpInput,
  type FillUpUpdate,
} from './fill-ups'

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

function useInvalidateVehicleLists() {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.vehicles.lists })
}

function useInvalidateVehicleListsAndFillUps() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.vehicles.lists }),
      queryClient.invalidateQueries({ queryKey: queryKeys.fillUps.all }),
    ])
}

function useInvalidateFillUps() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.fillUps.all })
}

export function useCreateVehicle() {
  const invalidate = useInvalidateVehicleLists()
  return useMutation({
    mutationFn: (input: VehicleInput) => createVehicle(input),
    onSuccess: invalidate,
  })
}

export function useUpdateVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  const invalidate = useInvalidateVehicleLists()
  return useMutation({
    mutationFn: (input: VehicleUpdate) => updateVehicle(vehicleId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
      return invalidate()
    },
  })
}

export function useArchiveVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  const invalidate = useInvalidateVehicleLists()
  return useMutation({
    mutationFn: () => archiveVehicle(vehicleId),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
      return invalidate()
    },
  })
}

export function useRestoreVehicle(vehicleId: string) {
  const queryClient = useQueryClient()
  const invalidate = useInvalidateVehicleLists()
  return useMutation({
    mutationFn: () => restoreVehicle(vehicleId),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.vehicles.detail(vehicleId), updated)
      return invalidate()
    },
  })
}

export function useDeleteVehicle(vehicleId: string) {
  const invalidate = useInvalidateVehicleListsAndFillUps()
  return useMutation({
    mutationFn: () => deleteVehicle(vehicleId),
    onSuccess: invalidate,
  })
}

export function useCreateFillUp(vehicleId: string) {
  const invalidate = useInvalidateFillUps()
  return useMutation({
    mutationFn: (input: FillUpInput) => createFillUp(vehicleId, input),
    onSuccess: invalidate,
  })
}

export function useUpdateFillUp(vehicleId: string, fillUpId: string) {
  const invalidate = useInvalidateFillUps()
  return useMutation({
    mutationFn: (input: FillUpUpdate) => updateFillUp(vehicleId, fillUpId, input),
    onSuccess: invalidate,
  })
}

export function useDeleteFillUp(vehicleId: string) {
  const invalidate = useInvalidateFillUps()
  return useMutation({
    mutationFn: (fillUpId: string) => deleteFillUp(vehicleId, fillUpId),
    onSuccess: invalidate,
  })
}
