export type ThemeId = 'default' | 'paper' | 'carbon' | 'racing'
export type DensityId = 'comfortable' | 'compact'
export type ShapeId = 'rounded' | 'sharp'

const THEME_KEY = 'driveiq.theme'
const DENSITY_KEY = 'driveiq.density'
const SHAPE_KEY = 'driveiq.shape'

export type ThemeOption = { id: ThemeId; label: string; accent: string }
export type DensityOption = { id: DensityId; label: string }
export type ShapeOption = { id: ShapeId; label: string }

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'default', label: 'Asphalt & Amber', accent: '#b45309' },
  { id: 'paper', label: 'Paper', accent: '#2456d6' },
  { id: 'carbon', label: 'Carbon', accent: '#ff7a1a' },
  { id: 'racing', label: 'Racing Red', accent: '#c8102e' },
]

export const DENSITY_OPTIONS: DensityOption[] = [
  { id: 'comfortable', label: 'Comfortable' },
  { id: 'compact', label: 'Compact' },
]

export const SHAPE_OPTIONS: ShapeOption[] = [
  { id: 'rounded', label: 'Rounded' },
  { id: 'sharp', label: 'Sharp' },
]

export function isThemeId(value: unknown): value is ThemeId {
  return THEME_OPTIONS.some((option) => option.id === value)
}

function readStored(
  key: string,
  valid: (value: string) => boolean,
): string | null {
  try {
    const stored = localStorage.getItem(key)
    if (stored !== null && valid(stored)) {
      return stored
    }
  } catch {
    // Fall through.
  }
  return null
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // A blocked storage API should not break the app.
  }
}

export function loadTheme(): ThemeId {
  return (readStored(THEME_KEY, (value) => isThemeId(value)) as ThemeId) ?? 'carbon'
}

export function applyTheme(id: ThemeId): void {
  const root = document.documentElement
  if (id === 'default') {
    root.removeAttribute('data-theme')
  } else {
    root.setAttribute('data-theme', id)
  }
  writeStored(THEME_KEY, id)
  const background = getComputedStyle(root).getPropertyValue('--bg').trim()
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta && background) {
    meta.setAttribute('content', background)
  }
}

export function loadDensity(): DensityId {
  return (
    (readStored(DENSITY_KEY, (value) => value === 'comfortable' || value === 'compact') as DensityId) ??
    'compact'
  )
}

export function applyDensity(id: DensityId): void {
  const root = document.documentElement
  if (id === 'comfortable') {
    root.removeAttribute('data-density')
  } else {
    root.setAttribute('data-density', id)
  }
  writeStored(DENSITY_KEY, id)
}

export function loadShape(): ShapeId {
  return (
    (readStored(SHAPE_KEY, (value) => value === 'rounded' || value === 'sharp') as ShapeId) ??
    'rounded'
  )
}

export function applyShape(id: ShapeId): void {
  const root = document.documentElement
  if (id === 'rounded') {
    root.removeAttribute('data-shape')
  } else {
    root.setAttribute('data-shape', id)
  }
  writeStored(SHAPE_KEY, id)
}

export type LanguageId =
  | 'flat'
  | 'material'
  | 'skeuo'
  | 'neumorphic'
  | 'neobrutal'
  | 'bento'
  | 'ledger'
  | 'instrument'
  | 'swiss'

const LANGUAGE_KEY = 'driveiq.language'

export type LanguageOption = { id: LanguageId; label: string }

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { id: 'flat', label: 'Flat' },
  { id: 'material', label: 'Material' },
  { id: 'skeuo', label: 'Skeuomorphic' },
  { id: 'neumorphic', label: 'Neumorphic' },
  { id: 'neobrutal', label: 'Neobrutal' },
  { id: 'bento', label: 'Bento' },
  { id: 'ledger', label: 'Ledger' },
  { id: 'instrument', label: 'Instrument' },
  { id: 'swiss', label: 'Swiss' },
]

export function loadLanguage(): LanguageId {
  return (
    (readStored(LANGUAGE_KEY, (value) =>
      LANGUAGE_OPTIONS.some((option) => option.id === value),
    ) as LanguageId) ?? 'instrument'
  )
}

export function applyLanguage(id: LanguageId): void {
  const root = document.documentElement
  if (id === 'flat') {
    root.removeAttribute('data-language')
  } else {
    root.setAttribute('data-language', id)
  }
  writeStored(LANGUAGE_KEY, id)
}
