import { ApiError } from '../api/client'
import * as fillUpApi from '../api/fill-ups'
import * as maintenanceApi from '../api/maintenance'
import * as reminderApi from '../api/reminders'
import * as vehicleApi from '../api/vehicles'
import type { FillUp, FillUpInput } from '../api/fill-ups'
import type { MaintenanceInput, MaintenanceRecord } from '../api/maintenance'
import type { MaintenanceReminder, ReminderInput } from '../api/reminders'
import type { Vehicle, VehicleInput } from '../api/vehicles'
import { todayISO } from '../dates'
import {
  accountDatabaseName,
  localDatabaseName,
  openLocalDatabase,
} from '../local/db'
import type {
  LocalFillUp,
  LocalMaintenanceRecord,
  LocalReminder,
  LocalVehicle,
  OutboxRecord,
} from '../local/types'
import { recordServiceTypes } from '../maintenance-types'
import { resetSyncReadyCache } from '../local/sync-meta'
import { clearPersistedQueryCache, queryClient } from '../query-client'

/**
 * Phase 2 account linking reuses the existing idempotent per-resource create
 * endpoints. This module builds a client-side merge preview from the account
 * API, classifies every local record, uploads the addable subset, and seeds the
 * account-scoped local database from server truth.
 *
 * The server has no revisions or tombstones yet, so:
 * - records with a matching UUID already on the account are kept as-is;
 * - records that cannot be uploaded stay in the local recovery copy;
 * - records with different UUIDs are merged additively.
 */

export type LinkEntity = 'vehicle' | 'fill_up' | 'maintenance' | 'reminder'

export type LinkCounts = {
  vehicles: number
  fillUps: number
  maintenance: number
  reminders: number
}

export type LinkSkipReason =
  | 'odometer_order'
  | 'duplicate_key'
  | 'duplicate_local_reminder'
  | 'account_reminder'
  | 'cost_mismatch'
  | 'invalid_vehicle'
  | 'invalid_fill_up'
  | 'invalid_maintenance'
  | 'invalid_reminder'
  | 'orphan'
  | 'vehicle_not_writable'
  | 'already_exists_elsewhere'
  | 'server_rejected'
  | 'archive_failed'

export type LinkSkip = {
  entity: LinkEntity
  id: string
  reason: LinkSkipReason
  message: string
}

export type LocalSnapshot = {
  vehicles: LocalVehicle[]
  fillUps: LocalFillUp[]
  maintenance: LocalMaintenanceRecord[]
  reminders: LocalReminder[]
  outbox: OutboxRecord[]
}

export type AccountVehicleData = {
  vehicle: Vehicle
  fillUps: FillUp[]
  maintenance: MaintenanceRecord[]
  reminders: MaintenanceReminder[]
}

export type AccountSnapshot = {
  vehicles: Vehicle[]
  /** Vehicles already on the account with readable child lists. */
  matched: Map<string, AccountVehicleData>
  /** Shared/deleted vehicles whose child lists could not be read. */
  unwritableVehicleIds: Set<string>
}

export type LinkPreview = {
  local: LinkCounts
  accountVehicles: number
  accountOnMatchedVehicles: LinkCounts
  willAdd: LinkCounts
  alreadyOnAccount: LinkCounts
  covered: LinkCounts
  skips: LinkSkip[]
  vehiclesToCreate: LocalVehicle[]
  fillUpsToCreate: LocalFillUp[]
  maintenanceToCreate: LocalMaintenanceRecord[]
  remindersToCreate: LocalReminder[]
  archiveVehicleIds: string[]
}

export type LinkPlan = LinkPreview & {
  snapshot: AccountSnapshot
}

export type ServerRecords = {
  vehicles: Map<string, Vehicle>
  fillUps: Map<string, FillUp>
  maintenance: Map<string, MaintenanceRecord>
  reminders: Map<string, MaintenanceReminder>
}

export type LinkApplyResult = {
  created: LinkCounts
  alreadyOnAccount: LinkCounts
  covered: LinkCounts
  skips: LinkSkip[]
  serverRecords: ServerRecords
}

export type LinkRun = LinkApplyResult & {
  preview: LinkPreview
}

export type LinkProgress = (
  done: number,
  total: number,
  label: string,
) => void

export function emptyLinkCounts(): LinkCounts {
  return { vehicles: 0, fillUps: 0, maintenance: 0, reminders: 0 }
}

export function isCoveredSkip(skip: LinkSkip): boolean {
  return (
    skip.reason === 'account_reminder' ||
    skip.reason === 'duplicate_local_reminder'
  )
}

function countsOf(snapshot: LocalSnapshot): LinkCounts {
  return {
    vehicles: snapshot.vehicles.length,
    fillUps: snapshot.fillUps.length,
    maintenance: snapshot.maintenance.length,
    reminders: snapshot.reminders.length,
  }
}

function toPreview(plan: LinkPlan): LinkPreview {
  return {
    local: plan.local,
    accountVehicles: plan.accountVehicles,
    accountOnMatchedVehicles: plan.accountOnMatchedVehicles,
    willAdd: plan.willAdd,
    alreadyOnAccount: plan.alreadyOnAccount,
    covered: plan.covered,
    skips: plan.skips,
    vehiclesToCreate: plan.vehiclesToCreate,
    fillUpsToCreate: plan.fillUpsToCreate,
    maintenanceToCreate: plan.maintenanceToCreate,
    remindersToCreate: plan.remindersToCreate,
    archiveVehicleIds: plan.archiveVehicleIds,
  }
}


/* -------------------------------------------------------------------------- */
/* Reading                                                                     */
/* -------------------------------------------------------------------------- */

/** Read every local entity from the on-device workspace, not the active DB. */
export async function readLocalSnapshot(): Promise<LocalSnapshot> {
  const db = await openLocalDatabase(localDatabaseName())
  const [vehicles, fillUps, maintenance, reminders, outbox] = await Promise.all([
    db.getAll('vehicles'),
    db.getAll('fill_ups'),
    db.getAll('maintenance'),
    db.getAll('reminders'),
    db.getAll('outbox'),
  ])
  return { vehicles, fillUps, maintenance, reminders, outbox }
}

/**
 * Fetch the account's vehicles and the child lists for local vehicle IDs that
 * already exist there. Archived and shared vehicles are included by asking for
 * `status=all`. A shared vehicle we cannot read is marked unwritable rather
 * than failing the whole preview.
 */
export async function fetchAccountSnapshot(
  localVehicleIds: Set<string>,
): Promise<AccountSnapshot> {
  const vehicles = await vehicleApi.listVehicles('all')
  const vehicleIds = new Set(vehicles.map((vehicle) => vehicle.id))
  const matched = new Map<string, AccountVehicleData>()
  const unwritableVehicleIds = new Set<string>()

  const matchedIds = Array.from(localVehicleIds).filter((id) =>
    vehicleIds.has(id),
  )
  await Promise.all(
    matchedIds.map(async (vehicleId) => {
      try {
        const [fillUps, maintenance, reminders] = await Promise.all([
          fillUpApi.listFillUps(vehicleId),
          maintenanceApi.listMaintenance(vehicleId),
          reminderApi.listReminders(vehicleId),
        ])
        const vehicle = vehicles.find((entry) => entry.id === vehicleId)
        if (vehicle) {
          matched.set(vehicleId, {
            vehicle,
            fillUps,
            maintenance,
            reminders,
          })
        }
      } catch (error) {
        if (
          error instanceof ApiError &&
          (error.status === 403 || error.status === 404)
        ) {
          unwritableVehicleIds.add(vehicleId)
          return
        }
        throw error
      }
    }),
  )

  return { vehicles, matched, unwritableVehicleIds }
}

/* -------------------------------------------------------------------------- */
/* Validation and payloads                                                     */
/* -------------------------------------------------------------------------- */

const NAIVE_DATE_TIME =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2})(?:\.\d+)?)?$/
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** Normalize an app-generated naive local date-time; reject timezone offsets. */
export function normalizeNaiveDateTime(value: string): string | null {
  const match = NAIVE_DATE_TIME.exec(value.trim())
  if (!match) {
    return null
  }
  return `${match[1]}T${match[2]}:${match[3] ?? '00'}`
}

function localNowNaive(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
    `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  )
}

function vehicleIssue(vehicle: LocalVehicle): string | null {
  if (
    !vehicle.name?.trim() ||
    !vehicle.make?.trim() ||
    !vehicle.model?.trim()
  ) {
    return 'The vehicle is missing a required name, make, or model.'
  }
  if (
    !Number.isInteger(vehicle.year) ||
    vehicle.year < 1886 ||
    vehicle.year > new Date().getFullYear() + 1
  ) {
    return 'The vehicle year is outside the accepted range.'
  }
  if (
    vehicle.starting_odometer_km !== null &&
    (!Number.isFinite(vehicle.starting_odometer_km) ||
      vehicle.starting_odometer_km < 0)
  ) {
    return 'The starting odometer must be zero or greater.'
  }
  return null
}

function fillUpIssue(fillUp: LocalFillUp): string | null {
  const filledAt = normalizeNaiveDateTime(fillUp.filled_at)
  if (!filledAt) {
    return 'Fill-up date and time must not include a time zone.'
  }
  if (!Number.isFinite(fillUp.odometer_km) || fillUp.odometer_km < 0) {
    return 'The odometer must be zero or greater.'
  }
  if (!Number.isFinite(fillUp.volume_l) || fillUp.volume_l <= 0) {
    return 'The volume must be greater than zero.'
  }
  if (
    !Number.isFinite(fillUp.price_per_liter) ||
    fillUp.price_per_liter <= 0
  ) {
    return 'The price must be greater than zero.'
  }
  if (filledAt > localNowNaive()) {
    return 'A fill-up date cannot be in the future.'
  }
  return null
}

function maintenanceIssue(record: LocalMaintenanceRecord): string | null {
  if (!record.service_type?.trim()) {
    return 'A service type is required.'
  }
  if (!DATE_ONLY.test(record.performed_at)) {
    return 'The performed date must be a calendar date.'
  }
  if (record.performed_at > todayISO()) {
    return 'A maintenance date cannot be in the future.'
  }
  if (!Number.isFinite(record.odometer_km) || record.odometer_km < 0) {
    return 'The odometer must be zero or greater.'
  }
  if (
    record.cost !== null &&
    (!Number.isFinite(record.cost) || record.cost < 0)
  ) {
    return 'The cost must be zero or greater.'
  }
  for (const item of record.items) {
    if (
      !item.name?.trim() ||
      !Number.isFinite(item.cost) ||
      item.cost < 0
    ) {
      return 'Every line item needs a name and a non-negative cost.'
    }
  }
  return null
}

function maintenanceCostMismatch(
  record: LocalMaintenanceRecord,
): boolean {
  if (record.cost === null || record.items.length === 0) {
    return false
  }
  const sum = record.items.reduce((total, item) => total + item.cost, 0)
  return Math.abs(sum - record.cost) > 0.011
}

function reminderIssue(reminder: LocalReminder): string | null {
  if (!reminder.service_type?.trim()) {
    return 'A service type is required.'
  }
  if (
    reminder.interval_days !== null &&
    (!Number.isInteger(reminder.interval_days) || reminder.interval_days <= 0)
  ) {
    return 'The day interval must be a whole number greater than zero.'
  }
  if (
    reminder.interval_km !== null &&
    (!Number.isFinite(reminder.interval_km) || reminder.interval_km <= 0)
  ) {
    return 'The distance interval must be greater than zero.'
  }
  if (reminder.due_on !== null && !DATE_ONLY.test(reminder.due_on)) {
    return 'The due date must be a calendar date.'
  }
  if (
    reminder.due_on === null &&
    reminder.interval_days === null &&
    reminder.interval_km === null
  ) {
    return 'Set a due date or an interval.'
  }
  if (!DATE_ONLY.test(reminder.baseline_at)) {
    return 'A baseline date is required.'
  }
  if (
    reminder.baseline_odometer_km !== null &&
    (!Number.isFinite(reminder.baseline_odometer_km) ||
      reminder.baseline_odometer_km < 0)
  ) {
    return 'The baseline odometer must be zero or greater.'
  }
  return null
}

export function vehiclePayload(
  vehicle: LocalVehicle,
): VehicleInput & { id: string } {
  return {
    id: vehicle.id,
    name: vehicle.name,
    make: vehicle.make,
    model: vehicle.model,
    year: vehicle.year,
    license_plate: vehicle.license_plate,
    starting_odometer_km: vehicle.starting_odometer_km,
    notes: vehicle.notes,
  }
}

export function fillUpPayload(
  fillUp: LocalFillUp,
): FillUpInput & { id: string } {
  return {
    id: fillUp.id,
    filled_at: normalizeNaiveDateTime(fillUp.filled_at) ?? fillUp.filled_at,
    odometer_km: fillUp.odometer_km,
    volume_l: fillUp.volume_l,
    price_per_liter: fillUp.price_per_liter,
    is_partial: fillUp.is_partial,
    station: fillUp.station,
    notes: fillUp.notes,
  }
}

export function maintenancePayload(
  record: LocalMaintenanceRecord,
): MaintenanceInput & { id: string } {
  return {
    id: record.id,
    service_type: record.service_type,
    service_types: recordServiceTypes(record),
    performed_at: record.performed_at,
    odometer_km: record.odometer_km,
    cost: record.cost,
    vendor: record.vendor,
    notes: record.notes,
    items: record.items.map((item) => ({
      name: item.name,
      cost: item.cost,
    })),
  }
}

export function reminderPayload(
  reminder: LocalReminder,
): ReminderInput & { id: string } {
  return {
    id: reminder.id,
    service_type: reminder.service_type,
    interval_days: reminder.interval_days,
    interval_km: reminder.interval_km,
    due_on: reminder.due_on,
    baseline_at: reminder.baseline_at,
    baseline_odometer_km: reminder.baseline_odometer_km,
  }
}

/* -------------------------------------------------------------------------- */
/* Planning                                                                    */
/* -------------------------------------------------------------------------- */

function groupBy<T>(
  items: T[],
  key: (item: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const groupKey = key(item)
    const group = groups.get(groupKey)
    if (group) {
      group.push(item)
    } else {
      groups.set(groupKey, [item])
    }
  }
  return groups
}

type FillUpKey = { time: string; odometer: number }

function compareFillUpKeys(a: FillUpKey, b: FillUpKey): number {
  return a.time === b.time
    ? a.odometer - b.odometer
    : a.time < b.time
      ? -1
      : 1
}

function fillUpKey(fillUp: {
  filled_at: string
  odometer_km: number
}): FillUpKey | null {
  const time = normalizeNaiveDateTime(fillUp.filled_at)
  if (!time || !Number.isFinite(fillUp.odometer_km)) {
    return null
  }
  return { time, odometer: fillUp.odometer_km }
}

function skip(
  entity: LinkEntity,
  id: string,
  reason: LinkSkipReason,
  message: string,
): LinkSkip {
  return { entity, id, reason, message }
}

/**
 * Classify every local record against the account snapshot. Pure: the result
 * drives both the preview UI and the upload plan.
 */
export function buildLinkPlan(
  local: LocalSnapshot,
  account: AccountSnapshot,
): LinkPlan {
  const skips: LinkSkip[] = []
  const accountIds = new Set(account.vehicles.map((vehicle) => vehicle.id))
  const accountVehicles = new Map(
    account.vehicles.map((vehicle) => [vehicle.id, vehicle]),
  )
  const createdByWorkspace = new Set(
    local.outbox.flatMap((record) =>
      record.op.kind === 'create-vehicle' ? [record.op.body.id] : [],
    ),
  )

  // Vehicles -----------------------------------------------------------------
  const vehiclesToCreate: LocalVehicle[] = []
  const archiveVehicleIds = new Set<string>()
  let alreadyVehicles = 0

  for (const vehicle of local.vehicles) {
    const issue = vehicleIssue(vehicle)
    if (issue) {
      skips.push(skip('vehicle', vehicle.id, 'invalid_vehicle', issue))
      continue
    }
    if (accountIds.has(vehicle.id)) {
      alreadyVehicles += 1
      const serverVehicle = accountVehicles.get(vehicle.id)
      if (
        vehicle.archived_at !== null &&
        serverVehicle?.archived_at === null &&
        createdByWorkspace.has(vehicle.id)
      ) {
        // A previous link attempt created the vehicle but did not archive it.
        archiveVehicleIds.add(vehicle.id)
      }
      continue
    }
    vehiclesToCreate.push(vehicle)
    if (vehicle.archived_at !== null) {
      archiveVehicleIds.add(vehicle.id)
    }
  }

  const localVehicleIds = new Set(
    vehiclesToCreate.map((vehicle) => vehicle.id),
  )
  const knownVehicleIds = new Set(
    Array.from(accountIds).concat(Array.from(localVehicleIds)),
  )

  // Fill-ups ----------------------------------------------------------------
  const fillUpsToCreate: LocalFillUp[] = []
  let alreadyFillUps = 0

  for (const [vehicleId, entries] of Array.from(groupBy(
    local.fillUps,
    (fillUp) => fillUp.vehicle_id,
  ))) {
    const accountFillUps = account.matched.get(vehicleId)?.fillUps ?? []
    const accountFillUpIds = new Set(
      accountFillUps.map((fillUp) => fillUp.id),
    )
    alreadyFillUps += entries.filter((fillUp) =>
      accountFillUpIds.has(fillUp.id),
    ).length

    if (!knownVehicleIds.has(vehicleId)) {
      for (const fillUp of entries) {
        if (!accountFillUpIds.has(fillUp.id)) {
          skips.push(
            skip(
              'fill_up',
              fillUp.id,
              'orphan',
              'The vehicle for this fill-up is missing or invalid.',
            ),
          )
        }
      }
      continue
    }
    if (account.unwritableVehicleIds.has(vehicleId)) {
      for (const fillUp of entries) {
        if (!accountFillUpIds.has(fillUp.id)) {
          skips.push(
            skip(
              'fill_up',
              fillUp.id,
              'vehicle_not_writable',
              'This shared vehicle is read-only for your account.',
            ),
          )
        }
      }
      continue
    }

    const accepted: Array<{ id: string; key: FillUpKey }> = accountFillUps
      .map((fillUp) => ({ id: fillUp.id, key: fillUpKey(fillUp) }))
      .filter(
        (entry): entry is { id: string; key: FillUpKey } =>
          entry.key !== null,
      )
      .sort((a, b) => compareFillUpKeys(a.key, b.key))

    const candidates: LocalFillUp[] = []
    for (const fillUp of entries) {
      if (accountFillUpIds.has(fillUp.id)) {
        continue
      }
      const issue = fillUpIssue(fillUp)
      if (issue) {
        skips.push(skip('fill_up', fillUp.id, 'invalid_fill_up', issue))
        continue
      }
      candidates.push(fillUp)
    }
    candidates.sort((a, b) =>
      compareFillUpKeys(fillUpKey(a) as FillUpKey, fillUpKey(b) as FillUpKey),
    )

    for (const fillUp of candidates) {
      const key = fillUpKey(fillUp)
      if (!key) {
        continue
      }
      if (
        accepted.some(
          (entry) =>
            entry.key.time === key.time &&
            entry.key.odometer === key.odometer,
        )
      ) {
        skips.push(
          skip(
            'fill_up',
            fillUp.id,
            'duplicate_key',
            'Another fill-up already has this date and odometer.',
          ),
        )
        continue
      }

      let previous: FillUpKey | undefined
      let next: FillUpKey | undefined
      for (const entry of accepted) {
        const comparison = compareFillUpKeys(entry.key, key)
        if (comparison < 0) {
          previous = entry.key
        } else if (comparison > 0) {
          next = entry.key
          break
        }
      }
      if (
        (previous && key.odometer <= previous.odometer) ||
        (next && key.odometer >= next.odometer)
      ) {
        skips.push(
          skip(
            'fill_up',
            fillUp.id,
            'odometer_order',
            'This reading breaks the odometer order; edit it before linking.',
          ),
        )
        continue
      }

      accepted.push({ id: fillUp.id, key })
      accepted.sort((a, b) => compareFillUpKeys(a.key, b.key))
      fillUpsToCreate.push(fillUp)
    }
  }

  // Maintenance -------------------------------------------------------------
  const maintenanceToCreate: LocalMaintenanceRecord[] = []
  let alreadyMaintenance = 0

  for (const [vehicleId, entries] of Array.from(groupBy(
    local.maintenance,
    (record) => record.vehicle_id,
  ))) {
    const accountIdsForVehicle = new Set(
      (account.matched.get(vehicleId)?.maintenance ?? []).map(
        (record) => record.id,
      ),
    )
    for (const record of entries) {
      if (accountIdsForVehicle.has(record.id)) {
        alreadyMaintenance += 1
        continue
      }
      if (!knownVehicleIds.has(vehicleId)) {
        skips.push(
          skip(
            'maintenance',
            record.id,
            'orphan',
            'The vehicle for this record is missing or invalid.',
          ),
        )
        continue
      }
      if (account.unwritableVehicleIds.has(vehicleId)) {
        skips.push(
          skip(
            'maintenance',
            record.id,
            'vehicle_not_writable',
            'This shared vehicle is read-only for your account.',
          ),
        )
        continue
      }
      if (maintenanceCostMismatch(record)) {
        skips.push(
          skip(
            'maintenance',
            record.id,
            'cost_mismatch',
            'The cost must equal the sum of its line items.',
          ),
        )
        continue
      }
      const issue = maintenanceIssue(record)
      if (issue) {
        skips.push(
          skip('maintenance', record.id, 'invalid_maintenance', issue),
        )
        continue
      }
      maintenanceToCreate.push(record)
    }
  }

  // Reminders ---------------------------------------------------------------
  const remindersToCreate: LocalReminder[] = []
  let alreadyReminders = 0
  let coveredReminders = 0

  for (const [vehicleId, entries] of Array.from(groupBy(
    local.reminders,
    (reminder) => reminder.vehicle_id,
  ))) {
    const accountReminders =
      account.matched.get(vehicleId)?.reminders ?? []
    const accountReminderIds = new Set(
      accountReminders.map((reminder) => reminder.id),
    )
    const accountServiceTypes = new Set(
      accountReminders.map((reminder) => reminder.service_type),
    )

    const remaining: LocalReminder[] = []
    for (const reminder of entries) {
      if (accountReminderIds.has(reminder.id)) {
        alreadyReminders += 1
      } else {
        remaining.push(reminder)
      }
    }

    for (const [serviceType, group] of Array.from(groupBy(
      remaining,
      (reminder) => reminder.service_type,
    ))) {
      const [winner, ...duplicates] = [...group].sort((a, b) =>
        a.updated_at === b.updated_at
          ? a.id.localeCompare(b.id)
          : a.updated_at < b.updated_at
            ? 1
            : -1,
      )
      for (const duplicate of duplicates) {
        coveredReminders += 1
        skips.push(
          skip(
            'reminder',
            duplicate.id,
            'duplicate_local_reminder',
            `Another on-device reminder already covers ${serviceType}.`,
          ),
        )
      }
      if (!winner) {
        continue
      }
      if (accountServiceTypes.has(serviceType)) {
        coveredReminders += 1
        skips.push(
          skip(
            'reminder',
            winner.id,
            'account_reminder',
            'The account already has a reminder for this service.',
          ),
        )
        continue
      }
      if (!knownVehicleIds.has(vehicleId)) {
        skips.push(
          skip(
            'reminder',
            winner.id,
            'orphan',
            'The vehicle for this reminder is missing or invalid.',
          ),
        )
        continue
      }
      if (account.unwritableVehicleIds.has(vehicleId)) {
        skips.push(
          skip(
            'reminder',
            winner.id,
            'vehicle_not_writable',
            'This shared vehicle is read-only for your account.',
          ),
        )
        continue
      }
      const issue = reminderIssue(winner)
      if (issue) {
        skips.push(skip('reminder', winner.id, 'invalid_reminder', issue))
        continue
      }
      remindersToCreate.push(winner)
    }
  }

  const accountOnMatchedVehicles = emptyLinkCounts()
  accountOnMatchedVehicles.vehicles = account.matched.size
  for (const data of Array.from(account.matched.values())) {
    accountOnMatchedVehicles.fillUps += data.fillUps.length
    accountOnMatchedVehicles.maintenance += data.maintenance.length
    accountOnMatchedVehicles.reminders += data.reminders.length
  }

  return {
    local: countsOf(local),
    accountVehicles: account.vehicles.length,
    accountOnMatchedVehicles,
    willAdd: {
      vehicles: vehiclesToCreate.length,
      fillUps: fillUpsToCreate.length,
      maintenance: maintenanceToCreate.length,
      reminders: remindersToCreate.length,
    },
    alreadyOnAccount: {
      vehicles: alreadyVehicles,
      fillUps: alreadyFillUps,
      maintenance: alreadyMaintenance,
      reminders: alreadyReminders,
    },
    covered: {
      vehicles: 0,
      fillUps: 0,
      maintenance: 0,
      reminders: coveredReminders,
    },
    skips,
    vehiclesToCreate,
    fillUpsToCreate,
    maintenanceToCreate,
    remindersToCreate,
    archiveVehicleIds: Array.from(archiveVehicleIds),
    snapshot: account,
  }
}

/* -------------------------------------------------------------------------- */
/* Preview and apply                                                           */
/* -------------------------------------------------------------------------- */

export async function previewWorkspaceLink(): Promise<LinkPreview> {
  const local = await readLocalSnapshot()
  const account = await fetchAccountSnapshot(
    new Set(local.vehicles.map((vehicle) => vehicle.id)),
  )
  return toPreview(buildLinkPlan(local, account))
}

/**
 * Re-read both sides immediately before uploading so the plan reflects any
 * change since the preview, then apply it. Throws on aborts (network, 401,
 * 5xx, unexpected failures); known per-record conflicts become skips.
 */
export async function linkWorkspace(
  onProgress?: LinkProgress,
): Promise<LinkRun> {
  const local = await readLocalSnapshot()
  const account = await fetchAccountSnapshot(
    new Set(local.vehicles.map((vehicle) => vehicle.id)),
  )
  const plan = buildLinkPlan(local, account)
  const result = await applyWorkspaceLink(plan, onProgress)
  return { preview: toPreview(plan), ...result }
}

function serverRecordsFrom(plan: LinkPlan): ServerRecords {
  const records: ServerRecords = {
    vehicles: new Map(),
    fillUps: new Map(),
    maintenance: new Map(),
    reminders: new Map(),
  }
  for (const vehicle of plan.snapshot.vehicles) {
    records.vehicles.set(vehicle.id, vehicle)
  }
  for (const data of Array.from(plan.snapshot.matched.values())) {
    for (const fillUp of data.fillUps) {
      records.fillUps.set(fillUp.id, fillUp)
    }
    for (const record of data.maintenance) {
      records.maintenance.set(record.id, record)
    }
    for (const reminder of data.reminders) {
      records.reminders.set(reminder.id, reminder)
    }
  }
  return records
}

function knownSkip(
  error: unknown,
  entity: LinkEntity,
  id: string,
  fallbackReason?: LinkSkipReason,
): LinkSkip | null {
  if (!(error instanceof ApiError)) {
    return null
  }
  if (error.status === 403) {
    return skip(
      entity,
      id,
      'vehicle_not_writable',
      'This shared vehicle is read-only for your account.',
    )
  }
  if (error.status === 404) {
    if (fallbackReason === 'archive_failed') {
      return skip(
        entity,
        id,
        'archive_failed',
        'The vehicle could not be archived on the account.',
      )
    }
    return skip(
      entity,
      id,
      entity === 'vehicle' ? 'already_exists_elsewhere' : 'vehicle_not_writable',
      entity === 'vehicle'
        ? 'This id already belongs to another account.'
        : 'The vehicle for this record is no longer available.',
    )
  }
  if (error.status === 409) {
    if (entity === 'fill_up') {
      return skip(
        entity,
        id,
        'odometer_order',
        'This reading breaks the odometer order; edit it before linking.',
      )
    }
    if (entity === 'reminder') {
      return skip(
        entity,
        id,
        'account_reminder',
        'The account already has a reminder for this service.',
      )
    }
    return skip(entity, id, 'server_rejected', error.detail)
  }
  if (error.status === 422) {
    const reason: LinkSkipReason =
      entity === 'vehicle'
        ? 'invalid_vehicle'
        : entity === 'fill_up'
          ? 'invalid_fill_up'
          : entity === 'maintenance'
            ? 'invalid_maintenance'
            : 'invalid_reminder'
    return skip(entity, id, reason, error.detail)
  }
  if (fallbackReason) {
    return skip(entity, id, fallbackReason, error.detail)
  }
  return null
}

export async function applyWorkspaceLink(
  plan: LinkPlan,
  onProgress?: LinkProgress,
): Promise<LinkApplyResult> {
  const created = emptyLinkCounts()
  const alreadyOnAccount = { ...plan.alreadyOnAccount }
  const covered = { ...plan.covered }
  const skips: LinkSkip[] = [...plan.skips]
  const serverRecords = serverRecordsFrom(plan)
  const total =
    plan.vehiclesToCreate.length +
    plan.archiveVehicleIds.length +
    plan.fillUpsToCreate.length +
    plan.maintenanceToCreate.length +
    plan.remindersToCreate.length
  let done = 0
  const step = (label: string) => {
    done += 1
    onProgress?.(done, total, label)
  }

  for (const vehicle of plan.vehiclesToCreate) {
    try {
      const saved = await vehicleApi.createVehicle(vehiclePayload(vehicle))
      serverRecords.vehicles.set(saved.id, saved)
      created.vehicles += 1
    } catch (error) {
      const known = knownSkip(error, 'vehicle', vehicle.id)
      if (!known) {
        throw error
      }
      skips.push(known)
    }
    step('Uploading vehicles…')
  }

  for (const vehicleId of plan.archiveVehicleIds) {
    if (!serverRecords.vehicles.has(vehicleId)) {
      step('Archiving vehicles…')
      continue
    }
    try {
      const saved = await vehicleApi.archiveVehicle(vehicleId)
      serverRecords.vehicles.set(saved.id, saved)
    } catch (error) {
      const known = knownSkip(error, 'vehicle', vehicleId, 'archive_failed')
      if (!known) {
        throw error
      }
      skips.push(known)
    }
    step('Archiving vehicles…')
  }

  for (const fillUp of plan.fillUpsToCreate) {
    try {
      const saved = await fillUpApi.createFillUp(
        fillUp.vehicle_id,
        fillUpPayload(fillUp),
      )
      serverRecords.fillUps.set(saved.id, saved)
      created.fillUps += 1
    } catch (error) {
      const known = knownSkip(error, 'fill_up', fillUp.id)
      if (!known) {
        throw error
      }
      skips.push(known)
    }
    step('Uploading fill-ups…')
  }

  for (const record of plan.maintenanceToCreate) {
    try {
      const saved = await maintenanceApi.createMaintenance(
        record.vehicle_id,
        maintenancePayload(record),
      )
      serverRecords.maintenance.set(saved.id, saved)
      created.maintenance += 1
    } catch (error) {
      const known = knownSkip(error, 'maintenance', record.id)
      if (!known) {
        throw error
      }
      skips.push(known)
    }
    step('Uploading maintenance…')
  }

  for (const reminder of plan.remindersToCreate) {
    try {
      const saved = await reminderApi.createReminder(
        reminder.vehicle_id,
        reminderPayload(reminder),
      )
      serverRecords.reminders.set(saved.id, saved)
      created.reminders += 1
    } catch (error) {
      const known = knownSkip(error, 'reminder', reminder.id)
      if (!known) {
        throw error
      }
      skips.push(known)
    }
    step('Uploading reminders…')
  }

  return {
    created,
    alreadyOnAccount,
    covered,
    skips,
    serverRecords,
  }
}

/* -------------------------------------------------------------------------- */
/* Finish                                                                      */
/* -------------------------------------------------------------------------- */

async function seedAccountDatabase(
  userId: string,
  records: ServerRecords,
): Promise<void> {
  try {
    const db = await openLocalDatabase(accountDatabaseName(userId))

    if (records.vehicles.size > 0) {
      const transaction = db.transaction('vehicles', 'readwrite')
      await Promise.all(
        Array.from(records.vehicles.values()).map((vehicle) =>
          transaction.store.put({ ...vehicle, sync_state: 'synced' }),
        ),
      )
      await transaction.done
    }

    if (records.fillUps.size > 0) {
      const transaction = db.transaction('fill_ups', 'readwrite')
      await Promise.all(
        Array.from(records.fillUps.values()).map((fillUp) =>
          transaction.store.put({ ...fillUp, sync_state: 'synced' }),
        ),
      )
      await transaction.done
    }

    if (records.maintenance.size > 0) {
      const transaction = db.transaction('maintenance', 'readwrite')
      await Promise.all(
        Array.from(records.maintenance.values()).map((record) =>
          transaction.store.put({ ...record, sync_state: 'synced' }),
        ),
      )
      await transaction.done
    }

    if (records.reminders.size > 0) {
      const transaction = db.transaction('reminders', 'readwrite')
      await Promise.all(
        Array.from(records.reminders.values()).map((reminder) =>
          transaction.store.put({ ...reminder, sync_state: 'synced' }),
        ),
      )
      await transaction.done
    }
  } catch {
    // Seeding is best-effort; online reads refetch and the local recovery copy
    // remains intact.
  }
}


/**
 * Copy device-only evidence whose parent survived the merge into the account
 * database as pending uploads. Attachments for skipped records stay in the
 * local recovery copy. The attachment sync engine picks these up after the
 * workspace switches to account mode.
 */
async function copyLocalAttachments(userId: string): Promise<void> {
  try {
    const localDb = await openLocalDatabase(localDatabaseName())
    const attachments = await localDb.getAll('attachments')
    if (attachments.length === 0) {
      return
    }
    const files = new Map(
      await Promise.all(
        attachments.map(async (attachment) => [
          attachment.sha256,
          await localDb.get('attachment_files', attachment.sha256),
        ] as const),
      ),
    )
    const accountDb = await openLocalDatabase(accountDatabaseName(userId))
    const transaction = accountDb.transaction(
      [
        'attachments',
        'attachment_files',
        'vehicles',
        'fill_ups',
        'maintenance',
      ],
      'readwrite',
    )
    const attachmentStore = transaction.objectStore('attachments')
    const fileStore = transaction.objectStore('attachment_files')
    for (const attachment of attachments) {
      if (attachment.deleted_at) {
        continue
      }
      const existing = await attachmentStore.get(attachment.id)
      if (existing?.server_revision != null) {
        continue
      }
      const parentStore =
        attachment.entity_type === 'vehicle'
          ? 'vehicles'
          : attachment.entity_type === 'fill_up'
            ? 'fill_ups'
            : 'maintenance'
      const parent = await transaction.objectStore(parentStore).get(
        attachment.entity_id,
      )
      if (!parent) {
        continue
      }
      const file = files.get(attachment.sha256)
      if (!file) {
        continue
      }
      await attachmentStore.put({
        ...attachment,
        sync_state: 'pending',
        server_revision: null,
        deleted_at: null,
        sync_error: null,
      })
      if (!(await fileStore.get(attachment.sha256))) {
        await fileStore.put(file)
      }
    }
    await transaction.done
  } catch {
    // Linking still succeeds; the local recovery copy keeps the evidence.
  }
}

async function recordLinkMetadata(userId: string): Promise<void> {
  try {
    const db = await openLocalDatabase(localDatabaseName())
    const transaction = db.transaction(['meta', 'outbox'], 'readwrite')
    await transaction.objectStore('meta').put({
      key: 'linked_account_id',
      value: userId,
    })
    await transaction.objectStore('meta').put({
      key: 'linked_at',
      value: new Date().toISOString(),
    })
    await transaction.objectStore('outbox').clear()
    await transaction.done
  } catch {
    // Metadata/outbox cleanup is best-effort; the local workspace is kept.
  }
}

/**
 * Drop account sync state left by a previous sign-in. The seeded records stay;
 * the first account pull starts from cursor zero and rebuilds conflicts.
 */
async function clearAccountSyncState(userId: string): Promise<void> {
  try {
    const db = await openLocalDatabase(accountDatabaseName(userId))
    const transaction = db.transaction(
      ['meta', 'conflicts', 'quarantine', 'outbox'],
      'readwrite',
    )
    await Promise.all([
      transaction.objectStore('meta').clear(),
      transaction.objectStore('conflicts').clear(),
      transaction.objectStore('quarantine').clear(),
      transaction.objectStore('outbox').clear(),
    ])
    await transaction.done
  } catch {
    // Best-effort; a stale cursor would still be caught by the access version.
  }
  resetSyncReadyCache(accountDatabaseName(userId))
}

/**
 * Seed the account database from server truth, clear bootstrap sync state, note
 * the link in the local workspace metadata, and drop pre-link query caches.
 * Does not change the workspace mode or delete the local workspace.
 */
export async function finishWorkspaceLink(
  userId: string,
  records: ServerRecords,
): Promise<void> {
  await seedAccountDatabase(userId, records)
  await copyLocalAttachments(userId)
  await clearAccountSyncState(userId)
  await recordLinkMetadata(userId)
  queryClient.clear()
  await clearPersistedQueryCache(userId)
}
