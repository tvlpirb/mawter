# 0016. Interactive 3D service map (prototype)

- Status: In progress
- Date: 2026-12-09
- Related ADRs: [0013 — Maintenance reminders are derived](../decisions/0013-derived-maintenance-reminders.md)

## Problem

The schedule and history are lists. Owners — especially of vehicles like a
Land Cruiser with several service points — think about where a component is,
not only its name. A map that can be rotated and zoomed makes the relationship
between a service point and the vehicle much clearer, particularly on a phone.

## Goals

- Render an original low-poly SUV in 3D with numbered service points.
- Rotate with one finger or a mouse, zoom with a pinch or the wheel, and reset
  the view.
- Offer a skeleton (see-through) view so underbody and engine-bay parts are visible.
- Map each point to an existing service type and show its status, last
  service, next due, spend, and actions.
- Keep a flat 2D map as the automatic fallback when WebGL is unavailable and
  as a user choice.
- Bundle the scene offline, lazy-load the 3D code, and keep touch page
  scrolling safe until the user chooses to explore the model.

## Non-goals

- Copying manufacturer workshop manuals, logos, CAD data, or exact clearances.
- Per-model or per-engine geometry, purchased glTF assets, or user uploads.
- Part numbers, torque specs, fluid capacities, or other reference content.
- Simulated repair steps, exploded diagrams, or physics.
- In-canvas text labels or an AR view.

## Acceptance criteria

- [x] Browsers with WebGL open the 3D map by default; browsers without it get
      the flat map with no broken canvas.
- [x] A 3D / Flat control switches views without losing the selected service.
- [x] Touch users can page-scroll over the canvas until they press
      **Explore in 3D**; **Done** returns the canvas to page scrolling.
- [x] Drag rotates, pinch/wheel zooms, the camera is bounded, and **Reset**
      returns to the framed view.
- [x] **Cutaway / Solid** toggles a transparent shell that exposes the engine,
      battery, air filter, coolant, transmission, fuel tank, and differential
      models.
- [x] Numbered 3D points and the service list stay in sync; selecting either
      updates the detail panel.
- [x] The detail shows status, last service, next due, service count, spend,
      and links to history, prefilled log, and reminder add/edit.
- [x] The default selection is the most urgent tracked service, falling back
      to the first point.
- [x] Untracked points are muted and explain how to start tracking.
- [x] Points are real buttons with accessible names and at least a 44×44 hit
      area; the canvas has an instruction label.
- [x] Archived vehicles are read-only, and the caption says the map is a
      guide, not a workshop manual.
- [x] Loading, WebGL failure, error, empty-service, and offline cached states
      are covered.

## API contract delta

None.

## Data and migration notes

None. The vehicle is procedural geometry; there is no external model asset to
license, download, or cache separately.

## Verification

- Unit tests for joining service types to schedule rows, counts, spend, and
  default urgency.
- Component tests for the flat fallback, 3D/Flat toggle, selection, untracked
  state, and action links.
- Manual: rotate/zoom on a phone, confirm page scroll works before Explore and
  after Done, switch Cutaway/Solid, open offline, and open an archived vehicle.
- Build check: the 3D scene is a separate lazy chunk.

## Open questions

- Is a procedural low-poly model sufficient, or should the next iteration use
  an original modelled glTF with better component shapes?
- Should the final version offer per-model silhouettes (Land Cruiser, pickup,
  van) and reference content beside the model?
- How does the scene perform on low-end phones with the cutaway and shadows on?
