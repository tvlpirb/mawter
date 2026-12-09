export type ServiceTypePreset = {
  key: string
  label: string
}

/** Common services offered as presets; any other text is a custom type. */
export const SERVICE_TYPE_PRESETS: ServiceTypePreset[] = [
  { key: 'oil_change', label: 'Oil change' },
  { key: 'oil_filter', label: 'Oil filter' },
  { key: 'air_filter', label: 'Air filter' },
  { key: 'cabin_filter', label: 'Cabin filter' },
  { key: 'tires', label: 'Tires' },
  { key: 'brakes', label: 'Brakes' },
  { key: 'battery', label: 'Battery' },
  { key: 'coolant', label: 'Coolant' },
  { key: 'transmission', label: 'Transmission' },
  { key: 'inspection', label: 'Inspection' },
  { key: 'registration', label: 'Registration' },
  { key: 'fuel_filter', label: 'Fuel filter' },
  { key: 'spark_plugs', label: 'Spark plugs' },
  { key: 'wiper_blades', label: 'Wiper blades' },
  { key: 'tire_rotation', label: 'Tire rotation' },
  { key: 'wheel_alignment', label: 'Wheel alignment' },
  { key: 'wheel_balancing', label: 'Wheel balancing' },
  { key: 'brake_fluid', label: 'Brake fluid' },
  { key: 'brake_rotors', label: 'Brake rotors' },
  { key: 'differential', label: 'Differential fluid' },
  { key: 'transfer_case', label: 'Transfer case fluid' },
  { key: 'power_steering', label: 'Power steering fluid' },
  { key: 'suspension', label: 'Suspension' },
  { key: 'steering', label: 'Steering' },
  { key: 'clutch', label: 'Clutch' },
  { key: 'alternator', label: 'Alternator' },
  { key: 'starter', label: 'Starter motor' },
  { key: 'belts', label: 'Belts & hoses' },
  { key: 'timing_belt', label: 'Timing belt' },
  { key: 'injectors', label: 'Injectors' },
  { key: 'ignition', label: 'Ignition coils' },
  { key: 'ac_service', label: 'A/C service' },
  { key: 'other', label: 'Other' },
]

const LABELS = new Map(SERVICE_TYPE_PRESETS.map((preset) => [preset.key, preset.label]))

export function isPresetServiceType(value: string): boolean {
  return LABELS.has(value)
}

/** Human label for a stored service type (preset key or custom text). */
export function maintenanceTypeLabel(value: string): string {
  return LABELS.get(value) ?? value
}

/** Order a primary service first, removing duplicates. */
export function orderedServiceTypes(
  primary: string,
  types: string[] = [],
): string[] {
  return [primary, ...types.filter((type) => type !== primary)]
}

/** All service types a record covers, falling back for older cached rows. */
export function recordServiceTypes(record: {
  service_type: string
  service_types?: string[]
}): string[] {
  const stored = record.service_types?.length
    ? record.service_types
    : undefined
  return orderedServiceTypes(record.service_type, stored)
}

/** Display label for everything a record covered, e.g. "Oil change + Oil filter". */
export function recordServiceLabel(record: {
  service_type: string
  service_types?: string[]
}): string {
  return recordServiceTypes(record)
    .map((type) => maintenanceTypeLabel(type))
    .join(' + ')
}
