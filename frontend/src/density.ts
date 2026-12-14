export type DensityId = 'compact' | 'comfortable'

const DENSITY_KEY = 'odojournal.density'

export type DensityOption = { id: DensityId; label: string; hint: string }

export const DENSITY_OPTIONS: DensityOption[] = [
  {
    id: 'compact',
    label: 'Compact',
    hint: 'Tighter rows and sections.',
  },
  {
    id: 'comfortable',
    label: 'Comfortable',
    hint: 'A little more breathing room.',
  },
]

export function isDensityId(value: unknown): value is DensityId {
  return DENSITY_OPTIONS.some((option) => option.id === value)
}

export function loadDensity(): DensityId {
  try {
    const stored = localStorage.getItem(DENSITY_KEY)
    if (stored !== null && isDensityId(stored)) {
      return stored
    }
  } catch {
    // Fall through.
  }
  return 'compact'
}

export function applyDensity(id: DensityId): void {
  document.documentElement.dataset.density = id
  try {
    localStorage.setItem(DENSITY_KEY, id)
  } catch {
    // A blocked storage API should not break the app.
  }
}
