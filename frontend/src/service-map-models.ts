import type { Vehicle } from './api/vehicles'

export type ServiceMapModelId = 'lc200' | 'civic2000'

export type ServiceMapCredit = {
  title: string
  author: string
  authorUrl: string
  sourceUrl: string
  license: string
  licenseUrl: string
}

export type AnchorNode = {
  name: string
  offset?: [number, number, number]
}

export type ServiceMapModel = {
  id: ServiceMapModelId
  label: string
  url: string
  scale: number
  rotationY: number
  position: [number, number, number]
  cameraTargetY: number
  distanceScale: number
  /** Which shell-group strategy the asset uses. */
  shellStrategy: 'lc200' | 'civic'
  /** Civic-only: top-level parts matching this are kept solid. */
  solidPattern?: RegExp
  glassPattern?: RegExp
  wheelPattern?: RegExp
  edgePattern?: RegExp
  /** Civic-only: service anchors resolved from named model nodes. */
  anchorNodes?: Partial<Record<string, AnchorNode>>
  /** 2D side-view positions, as percentages of the flat drawing. */
  flatHotspots?: Partial<Record<string, { x: number; y: number }>>
  showMechanicals: boolean
  credit: ServiceMapCredit
}

const LC200_CREDIT: ServiceMapCredit = {
  title: 'Toyota Landcruiser 200 Series Stock .FBX',
  author: 'claveranass',
  authorUrl: 'https://sketchfab.com/claveranass',
  sourceUrl:
    'https://sketchfab.com/3d-models/toyota-landcruiser-200-series-stock-fbx-3020fa24fc0b4f0bbf2b8d79e2a0af8c',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
}

const CIVIC_CREDIT: ServiceMapCredit = {
  title: '2000 Honda Civic',
  author: '5spokehubcap',
  authorUrl: 'https://sketchfab.com/5spokehubcap',
  sourceUrl:
    'https://sketchfab.com/3d-models/2000-honda-civic-ee33696a9a8343ac8da48075c023a840',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
}

export const SERVICE_MAP_MODELS: ServiceMapModel[] = [
  {
    id: 'lc200',
    label: 'Land Cruiser 200',
    url: '/models/lc200-claveranass/scene.glb',
    scale: 0.657,
    rotationY: Math.PI / 2,
    position: [0, 0.118, 0],
    cameraTargetY: 0.85,
    distanceScale: 1,
    shellStrategy: 'lc200',
    showMechanicals: true,
    credit: LC200_CREDIT,
  },
  {
    id: 'civic2000',
    label: 'Honda Civic (2000)',
    url: '/models/civic-2000-5spokehubcap/scene.glb',
    scale: 0.9588,
    rotationY: Math.PI / 2,
    position: [0.3285, 0.164, 0.3054],
    cameraTargetY: 0.68,
    distanceScale: 0.9,
    shellStrategy: 'civic',
    solidPattern:
      /(engine|airfilter|intake|radiator|transmission|seat|dashboard|steer|gauge|radio|floormat|shifter|intmirror|interior|doorpanel|carpet|brake|suspension|strut|swaybar|halfshaft|fueltank|battery|domelight|seatbelt|speaker|storage|exhaust|muffler|header|pedal|handbrake|steering)/i,
    glassPattern: /(glass|headlight|backlight|windshield|lightglass)/i,
    wheelPattern: /(wheel_|hubcap_|^tire_)/i,
    edgePattern:
      /(body|hood|trunk|door_|fender|bumper|windshield|backlight|doorglass|headlight|taillight)/i,
    anchorNodes: {
      oil_change: { name: 'meowcivic_engine_' },
      air_filter: { name: 'meowcivic_airfilter_' },
      coolant: { name: 'meowcivic_radiator_' },
      battery: {
        name: 'meowcivic_engine_',
        offset: [0.1, 0.12, 0.35],
      },
      tires: { name: 'tire_F_14x5.5' },
      brakes: { name: 'meowcivic_brake_R' },
      transmission: { name: 'meowcivic_transmission_' },
      differential: { name: 'meowcivic_halfshafts_F' },
      suspension: { name: 'meowcivic_strut_R' },
      fuel_filter: { name: 'meowcivic_fueltank_' },
    },
    flatHotspots: {
      oil_change: { x: 81.25, y: 58.33 },
      air_filter: { x: 77.5, y: 53.57 },
      coolant: { x: 87.5, y: 54.76 },
      battery: { x: 73.75, y: 53.57 },
      tires: { x: 76.25, y: 74.29 },
      brakes: { x: 25.6, y: 74.29 },
      transmission: { x: 65, y: 66.67 },
      differential: { x: 58.75, y: 70.24 },
      suspension: { x: 21.9, y: 70.24 },
      fuel_filter: { x: 41.25, y: 65.48 },
    },
    showMechanicals: false,
    credit: CIVIC_CREDIT,
  },
]

export function isServiceMapModelId(value: string | null): value is ServiceMapModelId {
  return SERVICE_MAP_MODELS.some((model) => model.id === value)
}

export function serviceMapModelFor(id: ServiceMapModelId): ServiceMapModel {
  return (
    SERVICE_MAP_MODELS.find((model) => model.id === id) ?? SERVICE_MAP_MODELS[0]!
  )
}

/** Pick a map for a vehicle, defaulting to the Land Cruiser map. */
export function inferServiceMapModel(vehicle: Vehicle | null): ServiceMapModelId {
  if (!vehicle) {
    return 'lc200'
  }
  const text = `${vehicle.make} ${vehicle.model} ${vehicle.name}`.toLowerCase()
  if (text.includes('civic')) {
    return 'civic2000'
  }
  if (text.includes('land cruiser') || text.includes('landcruiser')) {
    return 'lc200'
  }
  if (text.includes('honda')) {
    return 'civic2000'
  }
  return 'lc200'
}

const STORAGE_PREFIX = 'odojournal.serviceMapModel.'

export function loadServiceMapModel(vehicleId: string): ServiceMapModelId | null {
  try {
    const value = localStorage.getItem(`${STORAGE_PREFIX}${vehicleId}`)
    return isServiceMapModelId(value) ? value : null
  } catch {
    return null
  }
}

export function saveServiceMapModel(
  vehicleId: string,
  modelId: ServiceMapModelId,
): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${vehicleId}`, modelId)
  } catch {
    // Blocked storage should not break map switching.
  }
}
