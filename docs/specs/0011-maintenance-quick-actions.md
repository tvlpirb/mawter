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
- Offer starter reminders on a dedicated screen, reachable after adding a
  vehicle and from any existing vehicle, with a comprehensive grouped list,
  editable intervals, and custom services.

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
- [x] The action shows a confirmation with **Undo**, which deletes the
      just-logged record, and an optional inline **cost** prompt, and
      respects offline queueing.
- [x] Service history records can be selected in bulk and deleted after one
      confirmation.
- [x] Adding a vehicle continues to a Maintenance templates screen with a
      comprehensive, grouped service list, each with editable month/km
      intervals and a toggle.
- [x] Custom services can be added with a name and intervals.
- [x] The templates screen is reachable from the Maintenance tab of any
      existing vehicle.
- [x] Services that already have a reminder are marked Added and skipped.
- [x] A failed reminder does not block the others; intervals are converted
      from the user's units and months.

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
- Templates live on their own screen, opened after adding a vehicle and from
  the vehicle's schedule, and apply to any vehicle.
