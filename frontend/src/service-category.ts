export type ServiceCategory =
  | 'routine'
  | 'engine'
  | 'tires'
  | 'fluids'
  | 'chassis'
  | 'electrical'
  | 'admin'
  | 'other'

const CATEGORIES: Record<string, ServiceCategory> = {
  oil_change: 'routine',
  oil_filter: 'routine',
  air_filter: 'routine',
  cabin_filter: 'routine',
  fuel_filter: 'routine',
  wiper_blades: 'routine',
  spark_plugs: 'engine',
  belts: 'engine',
  timing_belt: 'engine',
  injectors: 'engine',
  ignition: 'engine',
  ac_service: 'engine',
  tires: 'tires',
  tire_rotation: 'tires',
  wheel_alignment: 'tires',
  wheel_balancing: 'tires',
  coolant: 'fluids',
  brake_fluid: 'fluids',
  transmission: 'fluids',
  differential: 'fluids',
  transfer_case: 'fluids',
  power_steering: 'fluids',
  brakes: 'chassis',
  brake_rotors: 'chassis',
  suspension: 'chassis',
  steering: 'chassis',
  clutch: 'chassis',
  battery: 'electrical',
  alternator: 'electrical',
  starter: 'electrical',
  inspection: 'admin',
  registration: 'admin',
}

/** The colour category for a service type; custom services are "other". */
export function serviceCategory(serviceType: string): ServiceCategory {
  return CATEGORIES[serviceType] ?? 'other'
}
