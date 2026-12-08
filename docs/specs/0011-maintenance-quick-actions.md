# 0011. Maintenance quick actions and starter templates

- Status: In progress
- Date: 2026-12-08
- Related ADRs: [0013 — Maintenance reminders are derived](../decisions/0013-derived-maintenance-reminders.md),
  [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)
- Parent: [0010 — Maintenance reminders](0010-maintenance-reminders.md)

## Problem

Logging a due service takes several taps, and a newly added vehicle starts
with an empty maintenance schedule. Both make the maintenance loop slower than
it should be.

## Goals

- Mark a reminder done in one tap, logging today's service at the current
  odometer.
- Offer a starter set of reminders when adding a vehicle, editable before
  saving.

## Non-goals

- Editing the logged record from the confirmation (it can be edited in history).
- Per-vehicle template libraries or sharing templates between vehicles.
- Changing due-state rules (ADR 0013).

## Acceptance criteria

- [x] A reminder row offers a one-tap **Done** action.
- [x] Done creates a maintenance record for today at the current odometer, with
      no cost, vendor, or notes; the reminder's due state resets immediately.
- [x] When no odometer is known, Done opens the prefilled maintenance form
      instead of failing.
- [x] The action shows a brief confirmation and respects offline queueing.
- [x] Adding a vehicle offers starter reminders (oil change, tire rotation,
      inspection) with editable month/km intervals and per-item toggles.
- [x] Templates are applied only after the vehicle is created; a failed
      reminder does not block the vehicle.
- [x] Starter changes submit only enabled rows, with intervals converted from
      the user's units and months.

## API contract delta

None — quick logging reuses `POST .../maintenance`; templates reuse
`POST .../maintenance-reminders`.

## Data and migration notes

None.

## Verification

- Component tests for one-tap Done (payload and confirmation) and for starter
  templates (defaults and tweaks).
- Manual: mark a reminder done and watch the schedule reset; add a vehicle with
  templates and confirm the schedule is populated.

## Decisions

- Done is direct (no confirmation dialog); mistakes are corrected in history.
- Starter templates live in the add-vehicle form, editable before saving.
