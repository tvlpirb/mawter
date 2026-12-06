# 0006. Canonical metric measurement storage

- Status: Accepted
- Date: 2026-12-04
- Supersedes: —
- Superseded by: —

## Context

Units are account-wide (metric or imperial) and may change. Measurements appear
across the app: vehicle odometers, fill-up volume and price per volume,
maintenance odometers, and trip distance. Storing values in the current
display unit makes a later unit switch ambiguous — existing values would be
reinterpreted or require a migration. Storing the unit per row preserves
intent but pushes conversion into every query and calculation.

## Decision

Store measurements canonically in metric units: kilometers for distance and
odometers, liters for volume, and derived values such as fuel economy from
canonical inputs. The API exposes canonical metric fields (for example
`starting_odometer_km`); the client converts to and from the account-wide unit
system for display and input. Conversion lives in one shared client module and
any server-side boundary layer. Store enough precision to round-trip without
visible drift, and format only at the edge.

Currency amounts are not measurements and are handled separately.

## Consequences

- Changing the account unit system is a display change, not a data migration.
- Measurement fields name or document their canonical unit (`_km`, `_l`).
- Clients convert values; tests cover conversion and rounding.
- Imported data from other systems must be normalized on entry.
- Derived values such as fuel economy are computed from canonical inputs and
  formatted for the account setting.
- Currency handling remains a separate open decision.

## Alternatives considered

- **Store in account units** — rejected: switching units corrupts historical
  values or forces a migration.
- **Value plus unit snapshot per row** — rejected: every calculation and query
  must normalize, inviting inconsistent math.
- **Store both canonical and display values** — rejected: duplicated state
  that can drift.
