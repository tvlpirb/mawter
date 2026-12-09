# 0014. Swipe actions on log rows

- Status: In progress
- Date: 2026-12-09
- Related ADRs: [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)

## Problem

Edit and delete sit behind a small ⋯ menu, which is slow one-handed on a
phone. The log is the most frequently changed part of the app, so those actions
should be reachable with a familiar gesture.

## Goals

- Swipe a fill-up row left to reveal Edit and Delete.
- Swipe a maintenance row left to reveal History, Edit, and Delete.
- Keep vertical scrolling and existing buttons unchanged.
- Never fire an action accidentally.

## Non-goals

- Swipe actions on vehicles, Activity, the schedule, or forms.
- Reordering, pinning, or archiving by swipe.
- Configurable action sets.

## Acceptance criteria

- [x] A horizontal left swipe on a touch or pen pointer reveals actions; a
      right swipe or a second tap closes them.
- [x] Vertical pointer movement scrolls the page normally and never opens
      actions.
- [x] Tapping row content while actions are open closes them instead of
      following a link.
- [x] Swipe actions do not run until their button is tapped, and destructive
      actions still go through the existing confirmation.
- [x] The revealed layer is skipped by screen readers and keyboard focus;
      every action remains available through the existing ⋯ menu and links.
- [x] Archived vehicles and bulk-selection mode expose no swipe actions.
- [x] Transitions are disabled under `prefers-reduced-motion`.
- [x] Mouse and desktop users see no change.

## API contract delta

None.

## Data and migration notes

None.

## Verification

- Component tests: swipe threshold opens and closes, vertical movement does
  not, content tap closes, action callbacks fire, and no layer is focusable.
- Manual: on a phone, scroll the log, swipe both row types, cancel a delete,
  and confirm back/scroll positions are unaffected.

## Open questions

- Should a full swipe (past a second threshold) run Delete directly? No for
  now; explicit buttons are safer.
