import { useEffect, useState } from 'react'

const DEFAULT_EXIT_MS = 160

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * Keeps an element mounted for a short exit animation after it closes.
 * Returns whether it should render and whether it is currently leaving.
 */
export function usePresence(
  open: boolean,
  exitMs: number = DEFAULT_EXIT_MS,
): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)

  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    if (open) {
      setMounted(true)
      setClosing(false)
      return
    }
    if (!mounted) {
      return
    }
    setClosing(true)
    const timer = setTimeout(
      () => {
        setMounted(false)
        setClosing(false)
      },
      prefersReducedMotion() ? 0 : exitMs,
    )
    return () => clearTimeout(timer)
  }, [open, mounted, exitMs])
  // oxlint-enable react/set-state-in-effect

  return { mounted, closing }
}
