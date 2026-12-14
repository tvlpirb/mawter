export type ThemeId =
  | 'default'
  | 'carbon'
  | 'cobalt'
  | 'jade'
  | 'graphite'

const THEME_KEY = 'odojournal.theme'

export type ThemeOption = { id: ThemeId; label: string; accent: string }

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'default', label: 'Workshop', accent: '#a13a15' },
  { id: 'cobalt', label: 'Cobalt', accent: '#1d4ed8' },
  { id: 'jade', label: 'Jade', accent: '#067552' },
  { id: 'carbon', label: 'Night shift', accent: '#f07a48' },
  { id: 'graphite', label: 'Graphite', accent: '#63ff8c' },
]

export function isThemeId(value: unknown): value is ThemeId {
  return THEME_OPTIONS.some((option) => option.id === value)
}

function readStoredTheme(): ThemeId | null {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    if (stored !== null && isThemeId(stored)) {
      return stored
    }
  } catch {
    // Fall through.
  }
  return null
}

export function loadTheme(): ThemeId {
  return readStoredTheme() ?? 'default'
}

export function applyTheme(id: ThemeId): void {
  const root = document.documentElement
  if (id === 'default') {
    root.removeAttribute('data-theme')
  } else {
    root.setAttribute('data-theme', id)
  }
  try {
    localStorage.setItem(THEME_KEY, id)
  } catch {
    // A blocked storage API should not break the app.
  }
  const background = getComputedStyle(root).getPropertyValue('--bg').trim()
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta && background) {
    meta.setAttribute('content', background)
  }
}
