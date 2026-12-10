import type { CurrencySymbol } from '../currency'
import { formatMoney, formatPricePerUnit } from '../currency'
import { formatDateShort, formatDateTime } from '../dates'
import { maintenanceTypeLabel, recordServiceTypes } from '../maintenance-types'
import type { SyncConflict, SyncEntity } from '../local/types'
import {
  convertPricePerLiterToDisplay,
  formatNumber,
  formatOdometer,
  formatVolume,
  volumeUnitLabel,
  type UnitSystem,
} from '../units'

/**
 * A conflict payload is a domain snapshot, not an API read record. These
 * helpers turn the two snapshots into labelled, formatted display rows without
 * touching the network or IndexedDB.
 */
export type ConflictField = {
  key: string
  label: string
  server: string
  local: string
  changed: boolean
  multiline?: boolean
}

export type ConflictDiff = {
  entity: SyncEntity
  fields: ConflictField[]
  serverDeleted: boolean
  localDeleted: boolean
}

export type ConflictDiffOptions = {
  units: UnitSystem
  symbol: CurrencySymbol
}

export const ENTITY_LABELS: Record<SyncEntity, string> = {
  vehicle: 'Vehicle',
  fill_up: 'Fill-up',
  maintenance: 'Maintenance',
  reminder: 'Reminder',
}

export const ACTION_LABELS: Record<string, string> = {
  create: 'Add',
  update: 'Edit',
  delete: 'Delete',
  archive: 'Archive',
  restore: 'Restore',
}

export function conflictLabel(
  conflict: Pick<SyncConflict, 'entity' | 'action'>,
): string {
  return `${ACTION_LABELS[conflict.action] ?? conflict.action} ${
    ENTITY_LABELS[conflict.entity] ?? conflict.entity
  }`
}

export function resolutionLabel(
  resolution: 'server' | 'local' | null | undefined,
): string {
  if (resolution === 'server') {
    return 'Kept server'
  }
  if (resolution === 'local') {
    return 'Kept this device'
  }
  return 'Resolved'
}

type Payload = Record<string, unknown> | null

type Formatter = (value: unknown, payload: Payload) => string

type FieldSpec = {
  key: string
  label: string
  format: Formatter
  multiline?: boolean
}

const DASH = '—'

function absent(value: unknown): boolean {
  return value === null || value === undefined
}

function text(value: unknown): string {
  return absent(value) ? DASH : String(value)
}

function yesNo(value: unknown): string {
  return value === true ? 'Yes' : value === false ? 'No' : DASH
}

function dateShort(value: unknown): string {
  return typeof value === 'string' && value ? formatDateShort(value) : DASH
}

function dateTime(value: unknown): string {
  return typeof value === 'string' && value ? formatDateTime(value) : DASH
}

function serviceLabel(value: unknown): string {
  return typeof value === 'string' && value
    ? maintenanceTypeLabel(value)
    : DASH
}

function serviceTypes(payload: Payload): string[] {
  if (!payload) {
    return []
  }
  const primary =
    typeof payload.service_type === 'string' ? payload.service_type : ''
  const stored = Array.isArray(payload.service_types)
    ? payload.service_types.filter(
        (value): value is string => typeof value === 'string',
      )
    : undefined
  return primary
    ? recordServiceTypes({ service_type: primary, service_types: stored })
    : (stored ?? [])
}

function servicesLabel(_value: unknown, payload: Payload): string {
  const types = serviceTypes(payload)
  return types.length
    ? types.map((type) => maintenanceTypeLabel(type)).join(' + ')
    : DASH
}

function itemsLabel(value: unknown, symbol: CurrencySymbol): string {
  if (!Array.isArray(value) || value.length === 0) {
    return DASH
  }
  return value
    .map((item) => {
      const entry =
        item && typeof item === 'object'
          ? (item as Record<string, unknown>)
          : {}
      const name =
        typeof entry.name === 'string' && entry.name ? entry.name : 'Item'
      const cost =
        typeof entry.cost === 'number' ? formatMoney(entry.cost, symbol) : DASH
      return `${name} — ${cost}`
    })
    .join('\n')
}

function odometer(value: unknown, units: UnitSystem): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatOdometer(value, units)
    : DASH
}

function volume(value: unknown, units: UnitSystem): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatVolume(value, units)
    : DASH
}

function money(value: unknown, symbol: CurrencySymbol): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatMoney(value, symbol)
    : DASH
}

function pricePerUnit(value: unknown, options: ConflictDiffOptions): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DASH
  }
  const display = convertPricePerLiterToDisplay(value, options.units)
  return `${formatPricePerUnit(display, options.symbol)}/${volumeUnitLabel(
    options.units,
  )}`
}

function intervalDays(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${formatNumber(value, 0)} days`
    : DASH
}

function fieldSpecs(
  entity: SyncEntity,
  options: ConflictDiffOptions,
): FieldSpec[] {
  if (entity === 'vehicle') {
    return [
      { key: 'name', label: 'Name', format: (value) => text(value) },
      { key: 'make', label: 'Make', format: (value) => text(value) },
      { key: 'model', label: 'Model', format: (value) => text(value) },
      { key: 'year', label: 'Year', format: (value) => text(value) },
      {
        key: 'license_plate',
        label: 'License plate',
        format: (value) => text(value),
      },
      {
        key: 'starting_odometer_km',
        label: 'Starting odometer',
        format: (value) => odometer(value, options.units),
      },
      {
        key: 'notes',
        label: 'Notes',
        format: (value) => text(value),
        multiline: true,
      },
    ]
  }

  if (entity === 'fill_up') {
    return [
      {
        key: 'filled_at',
        label: 'Filled at',
        format: (value) => dateTime(value),
      },
      {
        key: 'odometer_km',
        label: 'Odometer',
        format: (value) => odometer(value, options.units),
      },
      {
        key: 'volume_l',
        label: 'Volume',
        format: (value) => volume(value, options.units),
      },
      {
        key: 'price_per_liter',
        label: 'Price',
        format: (value) => pricePerUnit(value, options),
      },
      {
        key: 'is_partial',
        label: 'Partial fill',
        format: (value) => yesNo(value),
      },
      { key: 'station', label: 'Station', format: (value) => text(value) },
      {
        key: 'notes',
        label: 'Notes',
        format: (value) => text(value),
        multiline: true,
      },
    ]
  }

  if (entity === 'maintenance') {
    return [
      {
        key: 'service_type',
        label: 'Service',
        format: (value) => serviceLabel(value),
      },
      {
        key: 'service_types',
        label: 'Services',
        format: servicesLabel,
      },
      {
        key: 'performed_at',
        label: 'Performed',
        format: (value) => dateShort(value),
      },
      {
        key: 'odometer_km',
        label: 'Odometer',
        format: (value) => odometer(value, options.units),
      },
      {
        key: 'cost',
        label: 'Cost',
        format: (value) => money(value, options.symbol),
      },
      { key: 'vendor', label: 'Vendor', format: (value) => text(value) },
      {
        key: 'notes',
        label: 'Notes',
        format: (value) => text(value),
        multiline: true,
      },
      {
        key: 'items',
        label: 'Items',
        format: (value) => itemsLabel(value, options.symbol),
        multiline: true,
      },
    ]
  }

  return [
    {
      key: 'service_type',
      label: 'Service',
      format: (value) => serviceLabel(value),
    },
    {
      key: 'interval_days',
      label: 'Interval (days)',
      format: (value) => intervalDays(value),
    },
    {
      key: 'interval_km',
      label: 'Interval distance',
      format: (value) => odometer(value, options.units),
    },
    { key: 'due_on', label: 'Due on', format: (value) => dateShort(value) },
    {
      key: 'baseline_at',
      label: 'Baseline date',
      format: (value) => dateShort(value),
    },
    {
      key: 'baseline_odometer_km',
      label: 'Baseline odometer',
      format: (value) => odometer(value, options.units),
    },
  ]
}

function asPayload(value: unknown): Payload {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/** Compare snapshot values strictly, treating missing and null as absent. */
function normalizeValue(value: unknown): unknown {
  if (value === undefined) {
    return null
  }
  if (Array.isArray(value)) {
    return value.map((entry) => normalizeValue(entry))
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = normalizeValue(record[key])
        return result
      }, {})
  }
  return value
}

function sameValue(left: unknown, right: unknown): boolean {
  return (
    JSON.stringify(normalizeValue(left)) ===
    JSON.stringify(normalizeValue(right))
  )
}

export function buildConflictDiff(
  conflict: SyncConflict,
  options: ConflictDiffOptions,
): ConflictDiff {
  const serverPayload = asPayload(conflict.server_payload)
  const localPayload = asPayload(conflict.incoming_payload)
  const serverDeleted = Boolean(conflict.server_deleted)
  const localDeleted = Boolean(conflict.incoming_deleted)
  const deleted = serverDeleted || localDeleted

  const fields = fieldSpecs(conflict.entity, options).map((spec) => {
    const serverValue = serverPayload ? serverPayload[spec.key] : undefined
    const localValue = localPayload ? localPayload[spec.key] : undefined
    return {
      key: spec.key,
      label: spec.label,
      server: spec.format(serverValue, serverPayload),
      local: spec.format(localValue, localPayload),
      // A deleted side is presented as a whole-column state, not as a field
      // diff, so no row is "changed" in that case.
      changed: deleted ? false : !sameValue(serverValue, localValue),
      multiline: spec.multiline,
    }
  })

  return {
    entity: conflict.entity,
    fields,
    serverDeleted,
    localDeleted,
  }
}
