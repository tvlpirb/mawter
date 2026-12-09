import type { ReactNode } from 'react'

import { serviceCategory } from '../service-category'

type IconName =
  | 'drop'
  | 'airFilter'
  | 'cabinFilter'
  | 'fuelFilter'
  | 'oilFilter'
  | 'tire'
  | 'alignment'
  | 'brake'
  | 'battery'
  | 'bolt'
  | 'belt'
  | 'gear'
  | 'injector'
  | 'spring'
  | 'steering'
  | 'clipboard'
  | 'document'
  | 'snowflake'
  | 'wiper'
  | 'clutch'
  | 'wrench'

const ICONS: Record<IconName, ReactNode> = {
  drop: (
    <>
      <path d="M12 3.5c3.2 4 5 6.4 5 8.9a5 5 0 0 1-10 0c0-2.5 1.8-4.9 5-8.9Z" />
      <path d="M9.6 13.4c.2 1.4 1.1 2.3 2.4 2.5" />
    </>
  ),
  airFilter: (
    <>
      <rect x="3.5" y="7" width="17" height="10" rx="2" />
      <path d="M7 7v10M10.5 7v10M14 7v10M17.5 7v10" />
    </>
  ),
  cabinFilter: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M7 9h10M7 12h10M7 15h10" />
    </>
  ),
  fuelFilter: (
    <>
      <rect x="7" y="8" width="10" height="8" rx="3" />
      <path d="M3 12h4M17 12h4M9.5 10.5v3M12 10.5v3M14.5 10.5v3" />
    </>
  ),
  oilFilter: (
    <>
      <rect x="7" y="6.5" width="10" height="11" rx="2" />
      <path d="M9 6.5V4h6v2.5M7 11.5h10" />
    </>
  ),
  tire: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 4v3M12 17v3M4 12h3M17 12h3" />
    </>
  ),
  alignment: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" />
    </>
  ),
  brake: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M8.2 5.6c2.3-1.4 5.3-1.4 7.6 0" />
      <path d="M17.5 10.5h2.2v3h-2.2" />
    </>
  ),
  battery: (
    <>
      <rect x="3" y="8" width="16" height="9" rx="2" />
      <path d="M19 11h2v3h-2M7 8V6h3v2M12 8V6h3v2" />
    </>
  ),
  bolt: <path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z" />,
  belt: (
    <>
      <ellipse cx="12" cy="12" rx="8" ry="5" />
      <circle cx="7" cy="12" r="1.6" />
      <circle cx="17" cy="12" r="1.6" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M4.2 16.5l2.6-1.5M17.2 9l2.6-1.5" />
    </>
  ),
  injector: (
    <>
      <path d="M5 6h9l3 3v4H8l-3-4V6Z" />
      <path d="M8 13v3M12 13v5M16 13v3" />
    </>
  ),
  spring: (
    <>
      <path d="M8 4h8M8 20h8" />
      <path d="M9 7l6 2-6 2 6 2-6 2" />
    </>
  ),
  steering: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2" />
      <path d="M4.5 10.5h6M13.5 13.5h6M12 14v6" />
    </>
  ),
  clipboard: (
    <>
      <rect x="6" y="4" width="12" height="17" rx="2" />
      <path d="M9 4V3h6v1" />
      <path d="M9 10l1.5 1.5L13.5 8M9 16l1.5 1.5L13.5 14" />
    </>
  ),
  document: (
    <>
      <path d="M7 3h7l4 4v14H7V3Z" />
      <path d="M14 3v5h4M10 12h6M10 16h6" />
    </>
  ),
  snowflake: (
    <>
      <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9" />
    </>
  ),
  wiper: (
    <>
      <path d="M4 19c4-10 10-14 16-14" />
      <path d="M8 19l4-6M4 19h16" />
    </>
  ),
  clutch: (
    <>
      <path d="M6 4v9a3 3 0 0 0 3 3h4" />
      <path d="M13 13l3.5 3-3.5 3" />
    </>
  ),
  wrench: (
    <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-3-3 2.3-2.3Z" />
  ),
}

const SERVICE_ICONS: Record<string, IconName> = {
  oil_change: 'drop',
  oil_filter: 'oilFilter',
  air_filter: 'airFilter',
  cabin_filter: 'cabinFilter',
  fuel_filter: 'fuelFilter',
  tires: 'tire',
  tire_rotation: 'tire',
  wheel_alignment: 'alignment',
  wheel_balancing: 'alignment',
  brakes: 'brake',
  brake_rotors: 'brake',
  brake_fluid: 'drop',
  battery: 'battery',
  spark_plugs: 'bolt',
  ignition: 'bolt',
  alternator: 'bolt',
  belts: 'belt',
  timing_belt: 'belt',
  transmission: 'gear',
  differential: 'gear',
  transfer_case: 'gear',
  injectors: 'injector',
  suspension: 'spring',
  steering: 'steering',
  clutch: 'clutch',
  inspection: 'clipboard',
  registration: 'document',
  ac_service: 'snowflake',
  wiper_blades: 'wiper',
  coolant: 'drop',
  power_steering: 'drop',
}

function serviceIconName(serviceType: string): IconName {
  return SERVICE_ICONS[serviceType] ?? 'wrench'
}

type Props = {
  serviceType: string
  /** Skip the tile background, for inline use in dense rows. */
  inline?: boolean
}

/** A small line icon tile for a maintenance service type. */
export function ServiceIcon({ serviceType, inline = false }: Props) {
  const name = serviceIconName(serviceType)
  const category = serviceCategory(serviceType)
  return (
    <span
      className={`service-icon service-icon--cat-${category}${inline ? ' service-icon--inline' : ''}`}
      data-icon={name}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {ICONS[name]}
      </svg>
    </span>
  )
}
