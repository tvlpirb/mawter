import { Link, NavLink, Outlet } from 'react-router-dom'

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/vehicles', label: 'Vehicles', end: false },
  { to: '/activity', label: 'Activity', end: false },
  { to: '/settings', label: 'Settings', end: false },
]

function navLinkClass({ isActive }: { isActive: boolean }) {
  return `nav-link${isActive ? ' nav-link--active' : ''}`
}

function tabLinkClass({ isActive }: { isActive: boolean }) {
  return `tabbar__link${isActive ? ' tabbar__link--active' : ''}`
}

/** Responsive app frame: left rail on desktop, bottom tabs on mobile. */
export function AppShell() {
  return (
    <div className="shell">
      <aside className="rail">
        <Link className="brand" to="/">
          <span className="brand__mark" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 17a8 8 0 1 1 16 0" />
              <path d="M12 17l4.5-5.5" />
              <circle cx="12" cy="17" r="1.6" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <span>driveIQ</span>
        </Link>
        <nav className="rail__nav" aria-label="Primary">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={navLinkClass}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="shell__main">
        <main className="shell__content">
          <Outlet />
        </main>
        <nav className="tabbar" aria-label="Primary">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={tabLinkClass}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
