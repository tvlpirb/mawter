import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'

/** A swipeable, snap-scrolling row on mobile that becomes a grid on desktop. */
export function ChartCarousel({ children }: { children: ReactNode }) {
  return <div className="chart-carousel">{children}</div>
}

/** One tappable chart card that links to the full statistics screen. */
export function ChartSlide({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="chart-slide" to={to} viewTransition>
      {children}
    </Link>
  )
}
