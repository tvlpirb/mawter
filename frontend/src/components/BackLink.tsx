import type { MouseEvent, ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { BACK_STATE } from '../navigation'

type Props = {
  /** Where to go when there is no in-app history (e.g. a direct link). */
  to: string
  children: ReactNode
  className?: string
}

/**
 * A back link that follows history when possible so it returns to the screen
 * the user came from, and falls back to a known parent when the app was
 * entered directly.
 */
export function BackLink({ to, children, className }: Props) {
  const location = useLocation()
  const navigate = useNavigate()
  const canGoBack = location.key !== 'default'

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      !canGoBack ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }
    event.preventDefault()
    navigate(-1)
  }

  return (
    <Link
      className={className}
      to={to}
      replace
      state={BACK_STATE}
      viewTransition
      onClick={onClick}
    >
      {children}
    </Link>
  )
}
