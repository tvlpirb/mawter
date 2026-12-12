# 0027. Next up fleet card

- Status: Shipped
- Date: 2026-12-11
- Related ADRs: —

## Problem

Home is centred on one selected vehicle. To discover what needs attention
across the garage, the user has to open Reminders or each vehicle's Maintenance
tab. Home's selected-vehicle schedule only covers one car, so a second car's
overdue service is easy to miss, and showing both would duplicate maintenance
on the same screen. Maintenance is a core feature and should feel proactive
rather than buried.

## Goals

- Add a fleet-wide **Next up** card at the top of Home.
- Rank overdue and due-soon service reminders plus upcoming work due within 60
  days or 1,500 km across active vehicles. Later and not-started work stays on
  the full Service screen.
- Show the vehicle, service, due state, and a direct **Log service** action for
  the most urgent few items.
- Link to the full Reminders screen.
- Prompt users with no reminders to set up starter maintenance.
- Make the card useful with one vehicle and with several.

## Non-goals

- Fill-up/refuel predictions or smart form defaults.
- Push notifications, calendar exports, or document-expiry tracking.
- A new backend endpoint, sync payload, or database migration.
- Replacing the vehicle-level maintenance schedule.

## Acceptance criteria

- [x] Home shows a **Next up** card when there is at least one active vehicle.
- [x] The card aggregates reminders across all active vehicles, not just the
  selected one.
- [x] The card ranks overdue, then due-soon, then upcoming reminders due within
  60 days or 1,500 km, and shows at most three rows. Not-started and later work
  is omitted.
- [x] Each row shows the service, vehicle when there is more than one, the due
  date/distance context, and a **Log service** link that opens that vehicle's
  maintenance form with the service preselected.
- [x] The header links to **All reminders** and shows a concise overdue/due-soon
  summary.
- [x] When reminders exist but none fall inside the 60-day or 1,500 km horizon,
  the card shows an all-caught-up state and points later work to Service.
- [x] When no reminders exist, the card offers to set up starter maintenance for
  the selected or first active vehicle.
- [x] Fleet loading or errors never break the rest of Home; the card is hidden
  or degrades quietly.
- [x] The selected vehicle's detailed Service & reminders schedule is removed
  from Home; the vehicle screen remains the place for that detail.
- [x] No API contract or database migration is required.

## API contract delta

None. The card uses the existing per-vehicle reminder, maintenance, fill-up, and
vehicle queries through `useFleetData`.

## Data and migration notes

None. Due states continue to be derived on the client from reminders,
maintenance, fill-ups, and the latest odometer.

## Verification

- Home component tests for fleet ranking, the Log service links, and the
  no-reminders setup action.
- Full `./scripts/check.sh`.

Automated verification passes.

## Open questions

- Should the card later include document expiries or an estimated refuel
  window alongside maintenance? Those need new data and are separate features.
