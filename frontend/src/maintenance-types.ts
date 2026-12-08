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
