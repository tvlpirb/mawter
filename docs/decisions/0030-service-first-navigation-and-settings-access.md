# 0030. Service-first navigation with Settings behind a gear

- Status: Accepted
- Date: 2026-12-12
- Supersedes: —
- Superseded by: —

## Context

Mawter's core loop is maintenance: know what is due, log the service with
evidence, and compute the next due. Fuel fill-ups support that loop with
odometer and cost data, but they are not the organizing job. The navigation
still treated fuel-era destinations as peers — Home, Vehicles, Stats, Activity,
Settings — while the fleet maintenance overview lived at `/reminders`, outside
the tab bar.

Five items is the practical limit for the mobile bottom bar. Settings is
account and system configuration rather than a daily job, while Service is the
daily maintenance entry point. A sixth tab was rejected as too dense.

## Decision

- The persistent destinations become **Home**, **Vehicles**, **Service**,
  **Insights**, and **Activity**. The Stats tab label becomes **Insights**; the
  `/stats` route stays stable.
- **Service** is the fleet maintenance workspace: due/overdue/upcoming
  reminders grouped by urgency, a vehicle filter, the next due action, and
  **Log service** / **Add reminder** for the selected vehicle.
- **Settings** is a gear-only utility item at the far right of the same mobile
  tab bar, after the five content destinations. It has no text label, so it
  adds no vertical chrome and no extra bar; its position is identical on every
  screen, including deep screens. The desktop rail shows Settings as its last
  nav item. Opening Settings from a non-Home screen uses the normal tab replace
  rule, so returning to the tab restores its remembered level without
  duplicating the deep screen.
- Old `/reminders` links and bookmarks redirect to `/service`, preserving the
  `vehicle` query parameter.
- Reminders stay unconditional. There is no Fuel/Maintenance/Both preference
  and no navigation that hides maintenance: a due service is always a
  first-class concern.
- The walkthrough's reminder step points at the Service page
  (`/service`, anchor `service-header`).

## Consequences

- Maintenance is one tap from anywhere; fuel logging remains available through
  the add chooser, vehicle screens, Insights, and Activity.
- Settings takes one extra step on mobile and has no active tab while open. The
  tab bar still provides escape.
- The mobile bar has six equal columns: five labelled destinations and one
  gear-only utility item. Labels tighten slightly on phones up to 420px so
  they stay inside their cells; the gear has an accessible name instead of a
  visible label.
- Tab-path memory for the old `stats` key is unused; the new key is `insights`.
- Existing routes, the API, and the data model are unchanged.

## Alternatives considered

- **A full sixth labelled tab** — rejected: cramped labels. A gear-only utility
  item in the same bar keeps Settings persistent without another label.
- **A global mobile app bar with a gear** — rejected: too much vertical chrome
  and an empty-looking bar on Home, where the title already sits in the page.
- **A gear inside each page header** — rejected: its position varied with each
  screen's actions and it was missing on deep screens.
- **Replace Activity with Service** — viable, but Activity remains a distinct
  cross-vehicle history job and the rail/gear arrangement keeps five tabs.
- **Keep Settings as a tab and leave Service at `/reminders`** — rejected:
  maintenance stays second-class, contradicting the product direction.
- **A Fuel/Maintenance/Both lens** — rejected: due services are always serious;
  the product should not hide or deprioritize them by a user preference.
- **Settings as a modal** — rejected for now: Settings is URL-addressable and
  deep-linkable; a route survives reloads and links.
