# 0001. Vehicle management

- Status: Shipped
- Date: 2026-12-04
- Related ADRs: [0002 — Installable PWA shell](../decisions/0002-installable-pwa-shell.md),
  [0003 — Online-only data in v1](../decisions/0003-online-only-data.md),
  [0004 — Cascade permanent vehicle deletion](../decisions/0004-cascade-vehicle-deletion.md),
  [0005 — UUID identifiers](../decisions/0005-uuid-identifiers.md),
  [0006 — Canonical metric measurement storage](../decisions/0006-canonical-metric-storage.md),
  [0007 — Client-side routing with React Router](../decisions/0007-client-side-routing.md)

## Problem

Nothing in OdoJournal can be recorded until a vehicle exists, and every later
fill-up, maintenance record, and trip belongs to one. This is the first domain
feature and the first `/api/v1` resource. It also establishes the list,
empty-state, form, archive, and create/edit patterns that later features will
reuse.

## Goals

- Create, view, edit, archive, restore, and permanently delete vehicles.
- Keep the active vehicle list fast to scan on mobile and desktop.
- Reuse the design's full-screen mobile / side-panel desktop form pattern.
- Establish the first versioned API resource and its validation conventions.

## Non-goals

- Photo uploads, documents, VIN decoding, or telemetry. A locally generated
  initials avatar is in scope.
- Per-vehicle unit systems; units are account-wide (see the design overview).
- Bulk import or export.
- Reminders or scheduled maintenance.
- Fill-ups, maintenance, or trips themselves; those get their own briefs.
- Multi-user sharing or ownership.

## Acceptance criteria

- [x] The Vehicles screen lists active vehicles most recently updated first
      (`updated_at` descending, name ascending as a tie-breaker), with the name
      and a concise detail line (make/model/year). Archived vehicles are hidden
      by default.
- [x] Duplicate active names are allowed; lists and vehicle pickers always
      show make/model/year alongside the name so vehicles stay
      distinguishable.
- [x] Every vehicle shows a generated initials avatar in lists, detail, and
      pickers: initials derived from the name, in a deterministic color
      derived from the vehicle ID. No image is uploaded or stored.
- [x] An empty active list shows an empty state with an **Add vehicle**
      action.
- [x] The create form requires a name (trimmed, 1–80 characters), make (≤80),
      model (≤80), and year (1886 through the current year plus one). It
      accepts optional license plate (≤32), starting odometer (a number ≥0
      entered in the account's unit system and stored canonically as
      kilometers; ADR 0006), and notes (≤2000).
- [x] Invalid input shows inline field errors, keeps the entered values,
      moves focus to the first invalid field, and announces the error through
      an `aria-live` region.
- [x] A successful create returns to the list on mobile or closes the panel on
      desktop, shows the new vehicle, and announces success.
- [x] The edit form is pre-filled and updates only the changed fields with a
      partial update; omitted fields are not cleared.
- [x] Vehicle detail shows the stored fields and an archived indicator when
      applicable.
- [x] Archiving requires confirmation, removes the vehicle from the active
      list, and makes it available in the archived list with its archive date.
- [x] An archived vehicle can be restored to the active list.
- [x] Permanent deletion is available only for an archived vehicle. Its
      confirmation dialog names the vehicle and states that its fill-ups,
      maintenance records, and trips will also be permanently deleted.
- [x] Permanently deleting an archived vehicle deletes all vehicle-owned
      records in the same operation; no orphaned rows remain (ADR 0004).
- [x] While offline, vehicle mutations are disabled or fail with a clear
      offline/retry state. No write is silently queued (ADR 0003).
- [x] Mobile uses a full-screen form; desktop uses a side panel. The flow is
      keyboard accessible, has visible focus, and meets the design's touch and
      accessibility baseline.
- [x] The implementation matches `docs/openapi.yaml`; contract tests cover the
      new endpoints.

## API contract delta

All endpoints are under `/api/v1` and return JSON. `docs/openapi.yaml` is
updated in the implementation change.

| Method | Path | Purpose | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/v1/vehicles?status=active\|archived\|all` | List vehicles (default `active`) | 200 | 422 |
| `POST` | `/api/v1/vehicles` | Create a vehicle | 201 | 422 |
| `GET` | `/api/v1/vehicles/{vehicle_id}` | Vehicle detail | 200 | 404 |
| `PATCH` | `/api/v1/vehicles/{vehicle_id}` | Partial update | 200 | 404, 422 |
| `POST` | `/api/v1/vehicles/{vehicle_id}/archive` | Archive | 200 | 404 |
| `POST` | `/api/v1/vehicles/{vehicle_id}/restore` | Restore | 200 | 404 |
| `DELETE` | `/api/v1/vehicles/{vehicle_id}` | Permanently delete an archived vehicle and its logs | 204 | 404, 409 |

Shape notes:

- `Vehicle`: `id` (UUID string), `name`, `make`, `model`, `year`,
  `license_plate`, `starting_odometer_km`, `notes`, `archived_at`,
  `created_at`, `updated_at`. `archived_at` is `null` for active vehicles.
- `VehicleCreate`: `name`, `make`, `model`, and `year` are required; license
  plate, starting odometer, and notes are optional.
- `VehicleUpdate`: every field optional. Omitted fields are unchanged;
  optional nullable fields can be cleared with `null`, while required fields
  cannot be set to `null`.
- The list response is an envelope such as `{"items": [...]}`; pagination is
  deferred. The default order is `updated_at` descending, then `name`
  ascending.
- `DELETE` on an active vehicle returns `409` so clients must archive first.
- `DELETE` cascades to every vehicle-owned record in the same transaction
  (ADR 0004).
- Archive and restore are idempotent from the client's perspective.
- IDs are opaque UUID strings (ADR 0005); clients must not parse or order by
  them.
- Measurements use canonical metric fields (ADR 0006); this brief exposes
  `starting_odometer_km`, and the client converts to the account unit system.
- There is no avatar field; the client derives initials and a deterministic
  color from `name` and `id`.
- Validation errors follow the error shape documented in `docs/openapi.yaml`
  (FastAPI's 422 detail structure).

## Data and migration notes

- Add a `vehicles` table with:
  - `id` UUID primary key, generated server-side initially (ADR 0005),
  - `name`, `make`, `model` text, not null,
  - `year` integer, not null, with a range check,
  - `license_plate` nullable text,
  - `starting_odometer_km` nullable numeric, non-negative, stored canonically
    in kilometers (ADR 0006),
  - `notes` nullable text,
  - `archived_at` nullable timestamp,
  - `created_at` and `updated_at` timestamps, not null.
- Index `archived_at` for status filters and `updated_at` for the default list
  order; a composite `(archived_at, updated_at)` is acceptable.
- No unique constraint on `name`; duplicates are disambiguated by make, model,
  and year in the UI.
- No avatar or image columns; the avatar is derived in the client.
- For v1, "recently used" means the vehicle's `updated_at`. Revisit whether
  log activity should also bump it once fill-ups, maintenance, and trips
  exist.
- Archive is a state on the row (`archived_at`), not a separate table.
- Permanent deletion removes the row and cascades to all vehicle-owned
  records. Vehicle-owned tables declare `ON DELETE CASCADE` foreign keys to
  `vehicles` (ADR 0004); this applies to fill-ups, maintenance, trips, and
  future log tables.
- Ensure SQLite connections enable foreign keys (`PRAGMA foreign_keys=ON`) so
  cascades are enforced in development; PostgreSQL enforces them natively.
- Add one Alembic revision with a working `downgrade`; keep the DDL portable
  to PostgreSQL (no SQLite-only syntax).
- No changes to existing tables.

## Verification

- Backend pytest: create, list (all status filters), detail, partial update,
  archive, restore, permanent delete, validation boundaries, 404s,
  delete-before-archive `409`, and OpenAPI conformance.
- Frontend Vitest/RTL: empty, loading, error, and offline states; form
  validation; archive/restore/delete flows; avatar initials and deterministic
  color; the mobile and desktop form patterns.
- Contract: `uvx openapi-spec-validator docs/openapi.yaml`; backend contract
  tests cover the new endpoints.
- Manual: mobile full-screen form, desktop side panel, keyboard navigation,
  screen-reader labels, and offline behavior with the API stopped.
- Migration: `uv run alembic upgrade head` on a clean database, plus a
  downgrade/re-upgrade check.

## Open questions

None. All questions are resolved as of 2026-12-04.
