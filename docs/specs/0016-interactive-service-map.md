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

- Render a detailed exterior from licensed glTF models, with numbered
  service points.
- Choose a map per vehicle: the Land Cruiser 200 exterior or the 2000 Honda
  Civic sedan, inferred from the vehicle and overrideable from the map screen.
- Persist the chosen model per vehicle and keep the flat map as a fallback.
- Keep the supplied exterior proportions and shapes rather than approximate
  them with primitive boxes.
- Rotate with one finger or a mouse, zoom with a pinch or the wheel, and reset
  the view.
- Offer a skeleton (see-through) view so underbody and engine-bay parts are visible.
- Map each point to an existing service type and show its status, last
  service, next due, spend, and actions.
- Tint every point by urgency so the map reads at a glance: red when overdue,
  orange when due soon or at least 75% of an interval has elapsed, green when
  on track or completed, and muted when untracked or not started.
- Explain the colors with a legend and counts; color is never the only cue.
- Keep a flat 2D map as the automatic fallback when WebGL is unavailable and
  as a user choice.
- Bundle the scene offline, lazy-load the 3D code, and keep touch page
  scrolling safe until the user chooses to explore the model.

## Non-goals

- Copying manufacturer workshop manuals, logos, CAD data, or exact clearances.
- Manufacturer CAD, user uploads, or models beyond the checked-in Land
  Cruiser and 2000 Civic.
- Using the CC-BY-NC 2004 Civic asset; its license requires attribution and
  non-commercial use, and provenance must not be stripped.
- Part numbers, torque specs, fluid capacities, or other reference content.
- Simulated repair steps, exploded diagrams, or physics.
- In-canvas text labels or an AR view.

## Acceptance criteria

- [x] Browsers with WebGL open the 3D map by default; browsers without it get
      the flat map with no broken canvas.
- [x] A 3D / Flat control switches views without losing the selected service.
- [x] The flat view uses the selected model's side-view silhouette and
      hotspot layout rather than one generic car.
- [x] Touch users can page-scroll over the canvas until they press
      **Explore in 3D**; **Done** returns the canvas to page scrolling.
- [x] Drag rotates, pinch/wheel zooms, the camera is bounded, and **Reset**
      returns to the framed view.
- [x] **Skeleton / Solid** toggles a translucent shell that exposes engine,
      drivetrain, brake, suspension, and interior geometry.
- [x] A **3D model** selector offers Land Cruiser 200 and Honda Civic (2000),
      defaults from the vehicle's make/model, and remembers the choice per
      vehicle.
- [x] The Civic model uses its own detailed engine bay and interior in
      skeleton mode; the Land Cruiser uses the app's mechanical components.
- [x] Each model shows its correct author and CC-BY-4.0 credit.
- [x] Vehicle models are cached on first use rather than all being
      precached at install time.
- [x] The 2004 Civic model is not included or shipped.
- [x] Numbered 3D points and the service list stay in sync; selecting either
      updates the detail panel.
- [x] The detail shows status, last service, next due, service count, spend,
      and links to history, prefilled log, and reminder add/edit.
- [x] The default selection is the most urgent tracked service, falling back
      to the first point.
- [x] Untracked points are muted and explain how to start tracking.
- [x] Points are real buttons with accessible names and at least a 44×44 hit
      area; the canvas has an instruction label.
- [x] Every 3D pin and flat hotspot is tinted by urgency: overdue red, due soon
      or ≥75% of the interval elapsed orange, upcoming/completed green, and
      not started/untracked muted.
- [x] A legend beneath the map lists each tone with its count.
- [x] Pin, hotspot, and service-list accessible names include the service
      status, so the color is not the only cue.
- [x] Archived vehicles are read-only, and the caption says the map is a
      guide, not a workshop manual.
- [x] Loading, WebGL failure, error, empty-service, and offline cached states
      are covered.

## API contract delta

None.

## Data and migration notes

- Land Cruiser: **“Toyota Landcruiser 200 Series Stock .FBX”** by
  **claveranass**, licensed **CC-BY-4.0**, at
  `frontend/public/models/lc200-claveranass/scene.glb`.
- Civic: **“2000 Honda Civic”** by **5spokehubcap**, licensed **CC-BY-4.0**,
  at `frontend/public/models/civic-2000-5spokehubcap/scene.glb`. It includes
  the detailed engine bay and interior used in skeleton mode.
  - The **2004 Civic** asset is intentionally not used or shipped. It is
    CC-BY-NC-4.0, which requires author attribution and non-commercial use;
    removing provenance is not an option.
- Each asset was decimated and quantised with `gltf-transform optimize`
  (Meshopt compression and, for the Civic, WebP textures); the original
  `license.txt` and a `CREDITS.md` sit beside each. The app credits both
  authors and licenses in the map caption and Settings' About section.
- The Land Cruiser groups `Body`, `Wheels`, and `Interior`, which become
  translucent in skeleton mode; the app's mechanical components supply the
  interior. The Civic keeps its engine/interior parts solid while ghosting
  the exterior shell and wheels. Pin anchors come from model node positions
  for the Civic and shared service coordinates for the Land Cruiser.
- Both models have a matching flat side-view drawing and hotspot percentage
  layout; the flat view follows the same model selector as the 3D view.
- A procedural body remains as a fallback while a glTF loads or if it cannot
  be fetched. Vehicle models are runtime-cached on first use, so the map works
  offline after it has been opened once; there is no database change.
- Point tone is derived client-side from the existing schedule status and
  reminder progress (`progress >= 0.75` promotes an upcoming point to orange).
  No API or schema change is needed.

## Verification

- Unit tests for joining service types to schedule rows, counts, spend,
  default urgency, and tone mapping (overdue, due soon, 75%-elapsed upcoming,
  on-track upcoming, completed, untracked).
- Component tests for model-specific flat silhouettes, 3D/Flat toggle,
  selection, untracked state, action links, the tone legend with counts, and
  status-bearing accessible names.
- Manual: rotate/zoom on a phone, confirm page scroll works before Explore and
  after Done, switch Skeleton/Solid, open offline, open an archived vehicle,
  and confirm the model credit is visible.
- Build check: the 3D scene is a separate lazy chunk, both model files are emitted, and the Workbox runtime cache covers `/models/*.glb`.

## Open questions

- Are the Land Cruiser's mechanical component meshes detailed enough to sit
  beside the licensed exterior, or should they be modelled further?
- How does the scene perform on low-end phones with the decimated Civic
  exterior, wireframe edges, textures, and shadows on?
- If a permissive license or written permission for the 2004 Civic interior
  parts arrives, should they be added as an optional Civic variant?
- Is a flat 75%-of-interval early warning right for every service, or should
  long-interval services (tires, coolant) use a different threshold?
