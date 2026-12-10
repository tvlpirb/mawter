export type TemplateItem = {
  key: string
  label: string
  months: string
  km: string
}

export type TemplateGroup = {
  title: string
  items: TemplateItem[]
}

/** A comprehensive starter set, grouped by system. */
export const TEMPLATE_GROUPS: TemplateGroup[] = [
  {
    title: 'Routine',
    items: [
      { key: 'oil_change', label: 'Oil change', months: '12', km: '10000' },
      { key: 'oil_filter', label: 'Oil filter', months: '12', km: '10000' },
      { key: 'air_filter', label: 'Air filter', months: '12', km: '15000' },
      { key: 'cabin_filter', label: 'Cabin filter', months: '12', km: '15000' },
      { key: 'fuel_filter', label: 'Fuel filter', months: '24', km: '30000' },
      { key: 'spark_plugs', label: 'Spark plugs', months: '48', km: '60000' },
      { key: 'wiper_blades', label: 'Wiper blades', months: '12', km: '' },
    ],
  },
  {
    title: 'Tires and alignment',
    items: [
      { key: 'tires', label: 'Tires', months: '6', km: '10000' },
      { key: 'tire_rotation', label: 'Tire rotation', months: '6', km: '10000' },
      { key: 'wheel_alignment', label: 'Wheel alignment', months: '12', km: '' },
      { key: 'wheel_balancing', label: 'Wheel balancing', months: '12', km: '' },
    ],
  },
  {
    title: 'Fluids',
    items: [
      { key: 'coolant', label: 'Coolant flush', months: '24', km: '40000' },
      { key: 'brake_fluid', label: 'Brake fluid', months: '24', km: '' },
      { key: 'transmission', label: 'Transmission fluid', months: '36', km: '60000' },
      { key: 'differential', label: 'Differential fluid', months: '36', km: '40000' },
      { key: 'transfer_case', label: 'Transfer case fluid', months: '36', km: '40000' },
      { key: 'power_steering', label: 'Power steering fluid', months: '36', km: '40000' },
    ],
  },
  {
    title: 'Brakes and suspension',
    items: [
      { key: 'brakes', label: 'Brake pads', months: '24', km: '' },
      { key: 'brake_rotors', label: 'Brake rotors', months: '48', km: '' },
      { key: 'suspension', label: 'Suspension', months: '60', km: '' },
      { key: 'steering', label: 'Steering', months: '36', km: '' },
      { key: 'clutch', label: 'Clutch', months: '60', km: '' },
    ],
  },
  {
    title: 'Electrical and engine',
    items: [
      { key: 'battery', label: 'Battery', months: '48', km: '' },
      { key: 'alternator', label: 'Alternator', months: '60', km: '' },
      { key: 'starter', label: 'Starter motor', months: '60', km: '' },
      { key: 'belts', label: 'Belts & hoses', months: '60', km: '' },
      { key: 'timing_belt', label: 'Timing belt', months: '60', km: '' },
      { key: 'injectors', label: 'Injectors', months: '60', km: '' },
      { key: 'ignition', label: 'Ignition coils', months: '60', km: '' },
    ],
  },
  {
    title: 'Inspections and admin',
    items: [
      { key: 'inspection', label: 'Inspection', months: '12', km: '' },
      { key: 'registration', label: 'Registration', months: '12', km: '' },
      { key: 'ac_service', label: 'A/C service', months: '24', km: '' },
    ],
  },
]

export const SUGGESTED_TEMPLATE_KEYS = [
  'oil_change',
  'oil_filter',
  'tires',
  'inspection',
]

export function monthsToDays(months: number): number {
  return Math.round((months * 365) / 12)
}
