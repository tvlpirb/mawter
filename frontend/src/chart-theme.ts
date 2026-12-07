export type ChartTheme = {
  accent: string
  text: string
  grid: string
  surface: string
}

const FALLBACK: ChartTheme = {
  accent: '#ff7a1a',
  text: '#d7dce2',
  grid: '#2a2f36',
  surface: '#161a1e',
}

/**
 * Resolve the app's CSS custom properties to concrete colors for canvas/SVG
 * charts. Falls back to the Carbon palette when no document is available.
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
