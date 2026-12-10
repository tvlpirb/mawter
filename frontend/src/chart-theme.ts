export type ChartTheme = {
  accent: string
  text: string
  grid: string
  surface: string
}

const FALLBACK: ChartTheme = {
  accent: '#b4451f',
  text: '#615a4f',
  grid: '#d1c8b8',
  surface: '#f8f4eb',
}

/**
 * Resolve the app's CSS custom properties to concrete colors for canvas/SVG
 * charts. Falls back to the Workshop palette when no document is available.
 */
export function readChartTheme(): ChartTheme {
  if (typeof document === 'undefined') {
    return FALLBACK
  }
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string): string => {
    const value = styles.getPropertyValue(name).trim()
    return value || fallback
  }
  return {
    accent: read('--accent', FALLBACK.accent),
    text: read('--text', FALLBACK.text),
    grid: read('--border', FALLBACK.grid),
    surface: read('--surface', FALLBACK.surface),
  }
}
