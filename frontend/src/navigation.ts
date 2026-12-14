export type TabKey =
  | 'home'
  | 'vehicles'
  | 'service'
  | 'insights'
  | 'activity'
  | 'settings'

export interface TabDef {
  key: TabKey
  root: string
  label: string
}

/**
 * Settings is deliberately not a tab: it lives behind the header gear and the
 * desktop rail footer so Service can be a first-class destination.
 */
export const TABS: readonly TabDef[] = [
  { key: 'home', root: '/', label: 'Home' },
  { key: 'vehicles', root: '/vehicles', label: 'Vehicles' },
  { key: 'service', root: '/service', label: 'Service' },
  { key: 'insights', root: '/stats', label: 'Insights' },
  { key: 'activity', root: '/activity', label: 'Activity' },
  // A utility destination in the same bar, rendered as a gear icon only.
  { key: 'settings', root: '/settings', label: 'Settings' },
]

/** The tab a pathname belongs to, or null for non-tab routes (e.g. 404). */
export function tabKeyFromPath(pathname: string): TabKey | null {
  if (pathname === '/') {
    return 'home'
  }
  if (pathname.startsWith('/vehicles')) {
    return 'vehicles'
  }
  if (pathname === '/service' || pathname.startsWith('/service/')) {
    return 'service'
  }
  // Per-vehicle statistics (/vehicles/:id/stats) belong to Vehicles; the
  // fleet page is the top-level /stats destination, labelled Insights.
  if (pathname === '/stats') {
    return 'insights'
  }
  if (pathname.startsWith('/activity')) {
    return 'activity'
  }
  if (pathname.startsWith('/settings')) {
    return 'settings'
  }
  return null
}

/** True when the pathname is a tab's root screen (not a deeper route). */
export function isTabRoot(pathname: string): boolean {
  return TABS.some((tab) => tab.root === pathname)
}

export function tabDef(key: TabKey): TabDef {
  const def = TABS.find((tab) => tab.key === key)
  if (!def) {
    throw new Error(`Unknown tab key: ${key}`)
  }
  return def
}

const TAB_PATH_KEY = 'odojournal.tabPath'

/**
 * Form screens are transient: cancelling or saving should not make a tab
 * reopen them later. They end in `/new` or `/edit`.
 */
export function isTransientPath(pathname: string): boolean {
  return pathname.endsWith('/new') || pathname.endsWith('/edit')
}

/** The last route reached on each tab, persisted for the browser tab session. */
export function loadTabPaths(): Partial<Record<TabKey, string>> {
  try {
    const raw = sessionStorage.getItem(TAB_PATH_KEY)
    if (!raw) {
      return {}
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const result: Partial<Record<TabKey, string>> = {}
    for (const tab of TABS) {
      const value = parsed[tab.key]
      if (typeof value === 'string' && !isTransientPath(value)) {
        result[tab.key] = value
      }
    }
    return result
  } catch {
    return {}
  }
}

/** Record `pathname` as the current level of the tab it belongs to. */
export function rememberTabPath(pathname: string): void {
  const key = tabKeyFromPath(pathname)
  if (!key || isTransientPath(pathname)) {
    return
  }
  try {
    const all = loadTabPaths()
    if (all[key] === pathname) {
      return
    }
    all[key] = pathname
    sessionStorage.setItem(TAB_PATH_KEY, JSON.stringify(all))
  } catch {
    // Blocked storage should not break in-session navigation.
  }
}

export type NavDirection = 'forward' | 'back' | 'tab'

/**
 * Classify a navigation so the View Transition can move in the right
 * direction: forward slides in from the right, back slides in from the left,
 * and tab changes cross-fade.
 */
export function navigationDirection(
  prevPathname: string | null,
  nextPathname: string,
  action: 'POP' | 'PUSH' | 'REPLACE',
): NavDirection {
  if (prevPathname === null) {
    return 'tab'
  }
  if (tabKeyFromPath(prevPathname) !== tabKeyFromPath(nextPathname)) {
    return 'tab'
  }
  if (action === 'POP') {
    return 'back'
  }
  if (action === 'PUSH') {
    return 'forward'
  }
  return 'tab'
}

/** Link state that marks a navigation as going back, for the transition. */
export const BACK_STATE = { navDirection: 'back' } as const

export type NavState = { navDirection?: string } | null

/** The direction implied by a history entry's state, if it marks a back nav. */
export function directionFromState(state: unknown): NavDirection | null {
  if (state && typeof state === 'object') {
    const value = (state as { navDirection?: unknown }).navDirection
    if (value === 'back') {
      return 'back'
    }
  }
  return null
}
