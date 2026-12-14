# 0026. Maintenance quick add and defaults

- Status: Shipped
- Date: 2026-12-10
- Related ADRs: —

## Problem

Maintenance is a core part of OdoJournal, but the Home floating action button only
started a fill-up. Logging a service required finding the vehicle screen and
switching to the Maintenance tab. The Home maintenance area was labelled
“Reminders”, and the vehicle screens used the quieter “Add maintenance” label.
The starter maintenance setup preselected oil change, tires, and inspection but
not the oil filter, which commonly accompanies an oil change.

## Goals

- Make the Home floating action ask whether the user is adding a refuel or a
  service log.
- Give maintenance a primary, consistent **Log service** action on Home and
  the vehicle screen.
- Make the Home maintenance area read as service and reminders rather than
  only reminders.
- Preselect the oil filter in starter maintenance templates alongside the oil
  change.
- Keep the quick-add chooser keyboard-accessible and usable on mobile.

## Non-goals

- A new maintenance tab or fleet-wide maintenance calendar.
- Automatically adding an oil filter to every oil-change service record; that
  would silently log work the user may not have done.
- Changing the maintenance API, sync payloads, or database schema.
- Redesigning the vehicle detail layout.

## Acceptance criteria

- [x] The Home floating **+** button opens a chooser with **Refuel** and
  **Log service**.
- [x] The chooser supports Escape, a backdrop click, focus on the first item,
  and returns focus to the button when dismissed.
- [x] With no vehicle, the chooser offers **Add vehicle**.
- [x] Refuel opens the fill-up form; Log service opens the maintenance form for
  the selected vehicle.
- [x] Home surfaces maintenance through the fleet-wide **Next up** card
  (spec 0027); the selected vehicle's detailed schedule stays on the vehicle
  screen.
- [x] The vehicle screen header and service history use a primary
  **Log service** action; the form heading uses **Log service** / **Edit
  service**.
- [x] Starter maintenance templates preselect oil change, oil filter, tires,
  and inspection, and skip services that already have a reminder.
- [x] Existing fill-up, maintenance, navigation, and template tests stay green.

## API contract delta

None. `docs/openapi.yaml` is unchanged.

## Data and migration notes

None. All changes are presentational, navigation, and default-selection state.

## Verification

- Home component tests for both quick-add choices and the service action.
- Navigation tests for opening and cancelling a fill-up through the chooser.
- Maintenance and template tests for the renamed actions and the extra
  preselected oil filter.
- Manual: open Home, try both quick-add options, check the Next up card, then
  add a vehicle and confirm the starter templates include the oil filter.
- Full `./scripts/check.sh`.

## Post-ship adjustment

Home's selected-vehicle Service & reminders schedule was removed once the
fleet-wide Next up card shipped, so Home has one maintenance overview rather
than two. The vehicle screen still owns the detailed schedule.

## Open questions

- Should the service form offer a one-tap “Oil change + filter” preset that
  adds both services, without changing the default for users who only had the
  oil changed?
