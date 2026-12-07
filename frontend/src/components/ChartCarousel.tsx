import { useRef, type ReactNode, type TouchEvent } from 'react'
import { Link } from 'react-router-dom'

/**
 * A swipeable, snap-scrolling row on mobile that becomes a grid on desktop.
 *
 * On touch devices a fast horizontal flick scrolls to the next chart, while a
 * slow horizontal drag stays on the chart so its tooltip can scrub values.
 */
export function ChartCarousel({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null)

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0]
    if (touch) {
      touchStart.current = { x: touch.clientX, y: touch.clientY, t: Date.now() }
    }
  }

  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStart.current
    touchStart.current = null
    const element = ref.current
    const touch = event.changedTouches[0]
    if (!start || !element || !touch) {
      return
    }

    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    const dt = Date.now() - start.t
    const horizontal = Math.abs(dx) > Math.abs(dy) * 1.5
    const fast = dt < 300 && Math.abs(dx) > 30

    if (horizontal && fast) {
      const slide = element.querySelector<HTMLElement>('.chart-slide')
      const step = slide ? slide.clientWidth + 12 : element.clientWidth
      element.scrollBy({
        left: (dx < 0 ? 1 : -1) * step,
        behavior: 'smooth',
      })
    }
  }

  return (
    <div
      ref={ref}
      className="chart-carousel"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {children}
    </div>
  )
}

/** One tappable chart card that links to the full statistics screen. */
export function ChartSlide({
  to,
  state,
  children,
}: {
  to: string
  state?: Record<string, unknown>
  children: ReactNode
}) {
  return (
    <Link className="chart-slide" to={to} state={state} viewTransition>
      {children}
    </Link>
  )
}
