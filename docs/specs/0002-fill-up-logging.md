# 0002. Fill-up logging

- Status: Shipped
- Date: 2026-12-06
- Related ADRs:
  [0003 — Online-only data in v1](../decisions/0003-online-only-data.md),
  [0004 — Cascade permanent vehicle deletion](../decisions/0004-cascade-vehicle-deletion.md),
  [0005 — UUID identifiers](../decisions/0005-uuid-identifiers.md),
  [0006 — Canonical metric measurement storage](../decisions/0006-canonical-metric-storage.md),
  [0007 — Client-side routing with React Router](../decisions/0007-client-side-routing.md),
  [0008 — Currency as a display symbol](../decisions/0008-currency-display-symbol.md)

## Problem

Vehicles exist, but nothing is recorded against them. The core value of a car
logger is the fill-up log: when, how much fuel, what it cost, and the fuel
economy that follows. Without it, OdoJournal cannot answer "what mileage and cost
am I getting?" — the main reasons to log fuel at all.

## Goals

- Record a fuel fill-up: date and time, odometer (full reading or distance
  driven), fuel volume, price per unit, optional station and notes, and a
  full/partial-tank flag.
- Derive fuel economy (L/100km, km/L, MPG) and total cost from the entry.
- Link volume, price per unit, and total cost so any two compute the third,
  live as the user types, with the derived field cleared when a source field
  is cleared.
- Store measurements canonically (km, liters, price per liter); convert units
  and derive economy/cost in the client (ADR 0006, ADR 0008).

## Non-goals

- Running totals, charts, and cross-vehicle cost reports.
- Maintenance and trips.
- A cross-vehicle Activity feed; the list lives on the vehicle detail page.
- Currency conversion; currency is a display symbol only (ADR 0008).
- Bulk import/export. Local photo/PDF attachments are specified separately
  in [0020](0020-local-attachments-and-records.md).

## Acceptance criteria

- [x] From a vehicle's detail page, the user can open an **Add fill-up** form.
- [x] The form names the vehicle it belongs to with its monogram, name, and
      make/model, so the car is unambiguous when the log has several.
- [x] Create and edit forms always open at the top of the page, even when an
      earlier visit to the same form was scrolled.
- [x] The form has separate **date** and **time** fields, both required, which
      combine into one `filled_at` timestamp.
- [x] The form has a segmented **Odometer / Distance driven** control and
      shows the last known odometer (the previous entry's reading, or the
      vehicle's starting odometer). Entering a value in either mode derives
      the other.
- [x] The form requires odometer (or distance), volume, and **price per
      unit**; station and notes are optional, and a **partial fill** switch
      (default full) marks the tank as not full.
- [x] The price field shows the currency symbol and unit as its placeholder
      (e.g. `$ /L` or `$ /gal`) from Settings and the account unit system.
- [x] Volume, price per unit, and total cost are linked three ways: entering
      any two computes the third live as values are typed.
- [x] Clearing volume or price per unit clears total; clearing total clears
      price per unit (the derived field is cleared).
- [x] Validation runs live per field: an invalid value turns the field border
      red, a valid value turns it green, and an error message is announced.
      Required-but-empty fields are flagged on submit.
- [x] Validation rules: date and time required and not in the future,
      odometer > last known reading, volume > 0, price per unit > 0,
      station ≤ 80 characters, notes ≤ 2000 characters.
- [x] Saving creates the fill-up against the current vehicle and returns to
      the detail page, which lists it newest-first.
- [x] Each listed entry shows date/time, odometer, volume, price per unit,
      total cost, station, a partial-fill indicator, and computed economy.
- [x] Economy is selectable between L/100km, km/L, and MPG via a segmented
      control above the list, remembered across visits.
- [x] Economy is computed only for full-tank entries: distance from the
      previous full entry divided by the total volume since that entry
      (including any partial fills between). Partial entries show a dash.
- [x] Each row has a three-dot menu for **Edit** and **Delete**, and swiping
      the row right-to-left on touch screens reveals the same actions. Delete
      always asks for confirmation.
- [x] The user can edit a fill-up (full CRUD).
- [x] Deleting a vehicle cascades to its fill-ups; no orphaned rows remain
      (ADR 0004).
- [x] Offline, writes fail with the existing offline/retry state and nothing
      is queued (ADR 0003).
- [x] The list and form are keyboard-accessible and use the existing design
      system (full-page form on mobile, side panel on desktop).
- [x] The implementation matches `docs/openapi.yaml`; contract tests cover the
      new endpoints.

## API contract delta

All endpoints are under `/api/v1`. `docs/openapi.yaml` is updated in the
implementation change.

| Method | Path | Purpose | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/v1/vehicles/{vehicle_id}/fill-ups` | List fill-ups, newest first | 200 | 404, 422 |
| `POST` | `/api/v1/vehicles/{vehicle_id}/fill-ups` | Create a fill-up | 201 | 404, 409, 422 |
| `PATCH` | `/api/v1/vehicles/{vehicle_id}/fill-ups/{fill_up_id}` | Update a fill-up | 200 | 404, 409, 422 |
| `DELETE` | `/api/v1/vehicles/{vehicle_id}/fill-ups/{fill_up_id}` | Delete a fill-up | 204 | 404 |

Shape notes:

- `FillUp`: `id` (UUID), `vehicle_id` (UUID), `filled_at`
  (date-time, `YYYY-MM-DDTHH:MM:SS`, naive local), `odometer_km` (number ≥ 0),
  `volume_l` (number > 0), `price_per_liter` (number > 0), `is_partial`
  (boolean, false = full tank), `station` (string | null), `notes`
  (string | null), `created_at`, `updated_at`.
- `FillUpCreate`: `filled_at`, `odometer_km`, `volume_l`, `price_per_liter`
  required; `is_partial` (default false), `station`, `notes` optional.
- `FillUpUpdate`: every field optional; omitted fields are unchanged,
  nullable fields can be cleared with `null`.
- `FillUpList`: `{"items": [FillUp]}`, ordered by `filled_at` descending then
  `odometer_km` descending.
- Fuel economy and total cost are **not** returned by the API; the client
  derives them (ADR 0006, ADR 0008).
- An odometer that breaks per-vehicle ordering returns 409.
- The `vehicle_id` path parameter returns 404 when the vehicle does not exist.

## Data and migration notes

- The `fill_ups` table changes from the initial slice:
  - `date` (date) is replaced by `filled_at` (datetime, naive local, not null),
  - `price_per_liter` (float, not null, check `price_per_liter > 0`) is added,
  - `id`, `vehicle_id` (FK cascade), `odometer_km`, `volume_l`, `is_partial`,
    `station`, `notes`, `created_at`, `updated_at` are unchanged.
- The list index becomes `(vehicle_id, filled_at DESC, odometer_km DESC)`.
- A new Alembic revision renames the column, adds the price column, and
  rebuilds the index; keep the DDL portable and provide a working downgrade.

## Verification

- Backend pytest: create, list ordering, update, delete, validation
  boundaries (including `price_per_liter > 0` and `filled_at` not in the
  future), 404s, 409 ordering, cascade on vehicle deletion, and OpenAPI
  conformance.
- Frontend Vitest: unit tests for three-way linking and cascade clearing,
  price/volume unit conversion, and economy derivation (including partial
  fills); component tests for live red/green validation, the date/time split,
  the list, and offline state.
- `uvx openapi-spec-validator docs/openapi.yaml`; backend contract tests cover
  the new endpoints.
- Manual: mobile full-page form, desktop side panel, and keyboard navigation.

## Open questions

None — all questions are resolved as of 2026-12-06.
