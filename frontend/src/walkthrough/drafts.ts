import {
  deleteAttachmentsForEntity,
  deleteAttachmentsForVehicle,
} from '../data/attachments'
import { currentDatabaseName, openLocalDatabase } from '../local/db'
import type {
  LocalFillUp,
  LocalMaintenanceRecord,
  LocalReminder,
  LocalVehicle,
} from '../local/types'
import { recordServiceTypes } from '../maintenance-types'
import { enqueueOp } from '../offline/queue'
import { newId } from '../offline/id'
import { queryClient } from '../query-client'

export type TutorialDraftEntity =
  | 'vehicle'
  | 'fill_up'
  | 'maintenance'
  | 'reminder'

export type TutorialDraft = {
  entity: TutorialDraftEntity
  id: string
  vehicleId: string | null
}

type DraftSession = {
  databaseName: string
  drafts: TutorialDraft[]
}

export const SESSION_KEY = 'odojournal.walkthrough.drafts.v1'

/** The active in-memory session; null after a reload or when no tour runs. */
let activeSession: DraftSession | null = null

function persist(session: DraftSession): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  } catch {
    // Without sessionStorage an abandoned tour's drafts cannot be recovered
    // on the next start; the in-memory session still works for this tab.
  }
}

function readPersisted(): DraftSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) {
      return null
    }
    const value = JSON.parse(raw) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null
    }
    const record = value as Record<string, unknown>
    if (
      typeof record.databaseName !== 'string' ||
      !Array.isArray(record.drafts)
    ) {
      return null
    }
    const drafts = record.drafts.filter(
      (entry): entry is TutorialDraft =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as TutorialDraft).id === 'string' &&
        typeof (entry as TutorialDraft).entity === 'string',
    )
    return { databaseName: record.databaseName, drafts }
  } catch {
    return null
  }
}

/** Start capturing creates as tutorial drafts for the current database. */
export function beginDraftSession(
  databaseName: string = currentDatabaseName(),
): void {
  activeSession = { databaseName, drafts: [] }
  persist(activeSession)
}

export function isTutorialDrafting(): boolean {
  return activeSession !== null
}

export function readTutorialDrafts(): TutorialDraft[] {
  return (activeSession ?? readPersisted())?.drafts ?? []
}

export function hasTutorialDrafts(): boolean {
  return readTutorialDrafts().length > 0
}

/** Called by the repository after a create made during the tour. */
export function recordTutorialDraft(draft: TutorialDraft): void {
  if (!activeSession) {
    return
  }
  if (
    activeSession.drafts.some(
      (entry) => entry.entity === draft.entity && entry.id === draft.id,
    )
  ) {
    return
  }
  activeSession.drafts.push(draft)
  persist(activeSession)
}

export function clearDraftSession(): void {
  activeSession = null
  try {
    sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // Nothing else to clear.
  }
}

export type DraftCounts = {
  total: number
  vehicles: number
  fillUps: number
  maintenance: number
  reminders: number
}

export function summarizeTutorialDrafts(): DraftCounts {
  const counts: DraftCounts = {
    total: 0,
    vehicles: 0,
    fillUps: 0,
    maintenance: 0,
    reminders: 0,
  }
  for (const draft of readTutorialDrafts()) {
    counts.total += 1
    if (draft.entity === 'vehicle') {
      counts.vehicles += 1
    } else if (draft.entity === 'fill_up') {
      counts.fillUps += 1
    } else if (draft.entity === 'maintenance') {
      counts.maintenance += 1
    } else {
      counts.reminders += 1
    }
  }
  return counts
}

async function deleteDraft(
  databaseName: string,
  draft: TutorialDraft,
): Promise<void> {
  const db = await openLocalDatabase(databaseName)
  if (draft.entity === 'vehicle') {
    const children = [
      { store: 'fill_ups' as const, entityType: 'fill_up' as const },
      { store: 'maintenance' as const, entityType: 'maintenance' as const },
      { store: 'reminders' as const, entityType: null },
    ]
    for (const child of children) {
      const rows = await db.getAllFromIndex(
        child.store,
        'by_vehicle',
        draft.id,
      )
      for (const row of rows) {
        await db.delete(child.store, row.id)
        if (child.entityType) {
          await deleteAttachmentsForEntity(
            child.entityType,
            row.id,
            databaseName,
          )
        }
      }
    }
    await db.delete('vehicles', draft.id)
    await deleteAttachmentsForEntity('vehicle', draft.id, databaseName)
    await deleteAttachmentsForVehicle(draft.id, databaseName)
    return
  }

  const store =
    draft.entity === 'fill_up'
      ? 'fill_ups'
      : draft.entity === 'maintenance'
        ? 'maintenance'
        : 'reminders'
  await db.delete(store, draft.id)
  if (draft.entity !== 'reminder') {
    await deleteAttachmentsForEntity(draft.entity, draft.id, databaseName)
  }
}

async function removeSessionDrafts(session: DraftSession): Promise<number> {
  if (session.drafts.length === 0) {
    return 0
  }
  for (const draft of session.drafts) {
    await deleteDraft(session.databaseName, draft)
  }
  await queryClient.invalidateQueries()
  return session.drafts.length
}

/**
 * Remove the drafts created during a finished/skipped walkthrough, without
 * touching the server. Returns how many records were removed.
 */
export async function removeTutorialDrafts(): Promise<number> {
  const session = activeSession ?? readPersisted()
  if (!session) {
    return 0
  }
  const removed = await removeSessionDrafts(session)
  clearDraftSession()
  return removed
}

async function enqueueDraft(
  databaseName: string,
  draft: TutorialDraft,
): Promise<void> {
  const db = await openLocalDatabase(databaseName)
  if (draft.entity === 'vehicle') {
    const row = await db.get('vehicles', draft.id)
    if (!row) {
      return
    }
    await enqueueOp(
      { id: newId(), kind: 'create-vehicle', body: vehicleBody(row) },
      { databaseName },
    )
    return
  }
  if (draft.entity === 'fill_up') {
    const row = await db.get('fill_ups', draft.id)
    if (!row) {
      return
    }
    await enqueueOp(
      {
        id: newId(),
        kind: 'create-fill-up',
        vehicleId: row.vehicle_id,
        body: fillUpBody(row),
      },
      { databaseName },
    )
    return
  }
  if (draft.entity === 'maintenance') {
    const row = await db.get('maintenance', draft.id)
    if (!row) {
      return
    }
    await enqueueOp(
      {
        id: newId(),
        kind: 'create-maintenance',
        vehicleId: row.vehicle_id,
        body: maintenanceBody(row),
      },
      { databaseName },
    )
    return
  }
  const row = await db.get('reminders', draft.id)
  if (!row) {
    return
  }
  await enqueueOp(
    {
      id: newId(),
      kind: 'create-reminder',
      vehicleId: row.vehicle_id,
      body: reminderBody(row),
    },
    { databaseName },
  )
}

function vehicleBody(row: LocalVehicle) {
  return {
    id: row.id,
    name: row.name,
    make: row.make,
    model: row.model,
    year: row.year,
    license_plate: row.license_plate,
    starting_odometer_km: row.starting_odometer_km,
    notes: row.notes,
  }
}

function fillUpBody(row: LocalFillUp) {
  return {
    id: row.id,
    filled_at: row.filled_at,
    odometer_km: row.odometer_km,
    volume_l: row.volume_l,
    price_per_liter: row.price_per_liter,
    is_partial: row.is_partial,
    station: row.station,
    notes: row.notes,
  }
}

function maintenanceBody(row: LocalMaintenanceRecord) {
  return {
    id: row.id,
    service_type: row.service_type,
    service_types: recordServiceTypes(row),
    performed_at: row.performed_at,
    odometer_km: row.odometer_km,
    cost: row.cost,
    vendor: row.vendor,
    notes: row.notes,
    items: row.items.map((item) => ({ name: item.name, cost: item.cost })),
  }
}

function reminderBody(row: LocalReminder) {
  return {
    id: row.id,
    service_type: row.service_type,
    interval_days: row.interval_days,
    interval_km: row.interval_km,
    due_on: row.due_on,
    baseline_at: row.baseline_at,
    baseline_odometer_km: row.baseline_odometer_km,
  }
}

/**
 * Keep the drafts as real local records. In account mode this queues their
 * creates so they sync; local mode keeps them for a later account link.
 */
export async function keepTutorialDrafts(): Promise<number> {
  const session = activeSession ?? readPersisted()
  if (!session) {
    return 0
  }
  // A draft vehicle must exist on the server before its child creates are
  // pushed, regardless of the order the user created them in.
  const ordered = [...session.drafts].sort((left, right) => {
    if (left.entity === right.entity) return 0
    if (left.entity === 'vehicle') return -1
    if (right.entity === 'vehicle') return 1
    return 0
  })
  for (const draft of ordered) {
    await enqueueDraft(session.databaseName, draft)
  }
  clearDraftSession()
  if (session.drafts.length > 0) {
    window.dispatchEvent(new Event('odojournal:local-write'))
  }
  return session.drafts.length
}

/**
 * Remove drafts left behind by an abandoned tour (reload, tab close, or
 * sign-out). The active in-memory tour owns its session and is left alone.
 */
export async function cleanupAbandonedDrafts(): Promise<number> {
  if (activeSession) {
    return 0
  }
  const session = readPersisted()
  if (!session) {
    return 0
  }
  const removed = await removeSessionDrafts(session)
  clearDraftSession()
  return removed
}
