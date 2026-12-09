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

- Render a detailed Land Cruiser 200 Series exterior from the licensed CC-BY
  glTF model, with numbered service points.
- Keep the supplied exterior proportions and shapes rather than approximate
  them with primitive boxes.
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
- New per-model or per-engine geometry, manufacturer CAD, or user uploads.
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
- [x] **Skeleton / Solid** toggles a translucent shell that exposes the
      engine, battery, air filter, coolant, transmission, fuel tank, brakes,
      suspension, and differential models.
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

- Exterior: **“Toyota Landcruiser 200 Series Stock .FBX”** by
  **claveranass**, licensed **CC-BY-4.0**. The source was decimated and
  quantised with `gltf-transform optimize` (Meshopt compression) and saved as
  `frontend/public/models/lc200-claveranass/scene.glb`; the original
  `license.txt` and a `CREDITS.md` sit beside it.
- The app credits the author and license in the map caption and Settings'
  About section, as CC-BY requires.
- The model groups `Body`, `Wheels`, and `Interior`, which become translucent
  in skeleton mode. Service components are the app's own engine, drivetrain,
  brake, and suspension meshes; pin anchors come from the shared service-type
  coordinates.
- A procedural body remains as a fallback while the glTF loads or if it cannot
  be fetched. The PWA precaches `glb` assets alongside the app shell, so the
  map works offline after the first load. There is no database change.

## Verification

- Unit tests for joining service types to schedule rows, counts, spend, and
  default urgency.
- Component tests for the flat fallback, 3D/Flat toggle, selection, untracked
  state, and action links.
- Manual: rotate/zoom on a phone, confirm page scroll works before Explore and
  after Done, switch Skeleton/Solid, open offline, open an archived vehicle,
  and confirm the model credit is visible.
- Build check: the 3D scene is a separate lazy chunk and the glTF asset is precached.

## Open questions

- Are the app's mechanical component meshes detailed enough to sit beside the
  licensed exterior, or should they be modelled further?
- Should the final version offer other model years or body styles and
  reference content beside the model?
- How does the scene perform on low-end phones with the decimated exterior,
  wireframe edges, and shadows on?
