import { Link } from 'react-router-dom'

type Props = {
  /** Icon-only for tight headers; the accessible name stays "Search". */
  compact?: boolean
}

export function SearchLink({ compact = false }: Props) {
  return (
    <Link
      className={compact ? 'icon-button' : 'button button--ghost button--sm'}
      to="/search"
      aria-label="Search"
      viewTransition
    >
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </svg>
      {compact ? null : <span>Search</span>}
    </Link>
  )
}
