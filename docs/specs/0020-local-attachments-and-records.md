# 0020. Local attachments and vehicle records (stage 1)

- Status: Shipped
- Date: 2026-12-10
- Related ADRs: [0017 — IndexedDB local store and iOS persistence](../decisions/0017-indexeddb-local-store-ios-persistence.md),
  [0022 — Local-first account mode with a sync-ready bootstrap](../decisions/0022-local-first-account-mode-sync-ready-bootstrap.md)

## Problem

Owners have the numbers but not the paper: fuel receipts, service invoices,
photos of a part, and registration, insurance, or inspection PDFs live outside
the app. They want to attach that evidence to a fill-up, a maintenance record,
or the vehicle itself, find every attached record in one place, view it later
offline, and trust that a backup includes it.

Stage 1 delivers this entirely on-device. Syncing binary data across devices is
a separate storage and access problem and is deliberately out of scope.

## Goals

- Attach images (JPEG, PNG, WebP, HEIC) and PDFs to a vehicle or one of its
  fill-ups or maintenance records, with an optional caption.
- Store attachment metadata and bytes locally in IndexedDB so they survive
  reloads, app upgrades, and offline use.
- Strip EXIF and other image metadata by re-encoding client-side — GPS,
  camera, timestamps — after applying orientation so the image stays upright.
- Convert HEIC photos locally, using the browser's native decoder where it
  exists and a lazy-loaded WASM decoder elsewhere.
- Downscale images by default, show a preview of the processed result, and let
  the user choose **Keep full HD** (1920px long edge, high quality) when the
  optimized preview is not legible.
- Deduplicate identical processed files by SHA-256 so shared bytes are stored
  once and reclaimed when the last reference is deleted.
- View images in an in-app viewer and PDFs through a bundled, lazy-loaded
  `pdf.js` viewer with scripting, embedded files, and external navigation
  disabled.
- Provide a **Records** library that lists every attachment across vehicles,
  with its owning record, filters, and search.
- Include attachments, captions, and a versioned manifest in a ZIP backup
  alongside the existing CSV, and restore them from that backup.
- Prefer a direct-to-disk save when the browser grants it; otherwise warn
  above 250 MB and offer per-vehicle backups rather than truncating.
- Warn about storage: persistent-storage status, attachment size and count,
  browser usage and quota, and thresholds before the browser evicts data.
- Delete attachments with confirmation and clean up attachments when their
  parent record or vehicle is deleted.

## Non-goals

- Multi-device sync, backend uploads, and API or OpenAPI changes (stage 2).
- OCR or full-text search over attachment contents, annotations, or PDF page
  thumbnails.
- Receipt line-item extraction, expense categories, or accounting exports.
- Storing the original unprocessed image or HEIC file; the sanitized,
  optimized copy is the attachment.
- Virus scanning, PDF content sanitization, or encryption at rest beyond what
  the browser and OS provide.
- Sharing attachments outside the app with public links.

## Acceptance criteria

**Attaching and data**

- [x] From a fill-up, a maintenance record, and a vehicle, the user can add one
      or more image or PDF attachments via camera, photo library, or file
      picker.
- [x] The vehicle screen has a **Documents** section; fill-up and maintenance
      rows show an attachment count or icon when files exist.
- [x] Metadata includes id, vehicle and entity link, kind, original filename,
      optional caption (≤200 characters), MIME type, byte size, image
      dimensions, created time, and SHA-256 of the processed file.
- [x] Images must be valid JPEG, PNG, WebP, or HEIC and documents must be valid
      PDFs; the type is decided by magic bytes, not the filename or extension.
      Unsupported or corrupt files are rejected with a clear message.
- [x] HEIC is converted to a stored JPEG or WebP; the HEIC original is not
      persisted. If neither native nor WASM decoding is available, reject it
      with guidance.
- [x] Caps: 20 MB per source file, 5 MB per processed image, 250 MB soft and
      500 MB hard per workspace. Caps are enforced before anything is stored.

**EXIF and image processing**

- [x] Every stored image is decoded and re-encoded; the stored blob contains
      no EXIF, GPS, camera, or timestamp metadata.
- [x] EXIF orientation is applied before encoding so the stored image is
      upright.
- [x] The default processing caps the longest edge at 1600px and re-encodes at
      a receipt-friendly quality; the attach preview shows that result.
- [x] If the optimized preview is not legible, **Keep full HD** re-processes at
      a 1920px longest edge and quality 0.92, stepping quality down only enough
      to stay under the 5 MB processed-image cap.
- [x] The original file is never persisted beside the processed image.
- [x] An image that fails to decode is rejected without storing a partial
      record or blob.

**Safe viewing**

- [x] Images render from local blobs in an in-app viewer with zoom; object URLs
      are revoked when it closes.
- [x] PDFs render through the bundled `pdf.js` canvas viewer with PDF
      JavaScript, embedded files, and external navigation disabled; `pdf.js`
      is lazy-loaded.
- [x] No attachment is loaded from a remote URL, and filenames are never used
      as paths or inline content types; the viewer uses the sniffed MIME type.
- [x] Captions are shown in the viewer and listing.
- [x] Deleting an attachment asks for confirmation and removes both metadata
      and bytes.

**Records library**

- [x] A `/records` screen lists every attachment across all vehicles, newest
      first, showing thumbnail or file-type icon, caption or filename, vehicle,
      owning record type, date, and size.
- [x] Stage 1 lists records that have attachments; attachment-less fill-ups
      and maintenance records remain in Activity and the vehicle history.
- [x] Filters cover vehicle, file kind, and owning record type; search matches
      the caption, filename, and vehicle name.
- [x] Each row opens the viewer, links back to the owning fill-up, maintenance
      record, or vehicle, and offers delete with confirmation.
- [x] The screen is reachable from Settings and from the vehicle Documents
      section, is not a bottom tab, and has empty, loading, and error states.

**Persistence and lifecycle**

- [x] Attachments survive a reload and an app restart and work offline.
- [x] The local IndexedDB schema is migrated to a new version that adds the
      attachment stores and indexes; existing data is untouched.
- [x] Processed files are content-addressed by SHA-256 and stored once; two
      attachments with identical processed bytes share a blob, and the blob is
      removed only when its last reference is deleted.
- [x] Attachments are labelled device-only until stage 2 and are never added to
      the sync outbox.
- [x] Deleting a fill-up, maintenance record, or vehicle also deletes its
      attachments (using the existing confirmation flow); orphaned attachments
      are cleaned up on load.

**Backup**

- [x] **Export OdoJournal archive** produces the existing CSV, a versioned
      `attachments.json` manifest, and attachment files named by content hash;
      the Fuelio-compatible CSV export stays available. The archive and import
      flow are detailed in [spec 0034](0034-odojournal-archive-import-export.md).
- [x] The manifest records each attachment's entity link, caption, filename,
      MIME type, hash, and metadata.
- [x] Export asks to save through the File System Access API with the browser's
      permission prompt where available, and reports progress.
- [x] A direct save falls back to a normal download when the permission or
      picker is unavailable.
- [x] A permission denial is reported by falling back to a normal download;
      the user can run the export again to retry.
- [x] A full backup above the 250 MB in-memory limit explicitly explains the
      limitation and offers per-vehicle ZIPs instead of truncating or failing
      silently.
- [x] Settings states that large backups may need to be split per vehicle when
      the browser cannot save directly to disk.
- [x] Per-vehicle ZIPs can be imported back into the same workspace, one at a
      time.
- [x] Importing a backup restores records and re-links attachments whose
      parent ids exist; missing or orphaned files are reported, not silently
      dropped.
- [x] The export reports progress and blocks a full archive above 250 MB with
      an explanation.

**Storage warnings**

- [x] Settings shows attachment count and size, browser usage and quota, and
      persistent-storage status.
- [x] A warning appears when persistent storage is not granted, when
      attachments reach the soft cap, and when browser usage reaches 75% or
      90% of the estimate.
- [x] Attaching is blocked at the hard cap or at 90% browser usage, with
      guidance to delete attachments or export a backup.
- [x] The iOS tab-versus-installed guidance explains that attachments can be
      evicted outside an installed app.

## API contract delta

None. Stage 1 is client-only: no endpoints, no `docs/openapi.yaml` change, and
no sync-push change. Attachments are local-only and marked non-syncable. Stage
2 will add metadata and content endpoints and needs its own ADR.

## Data and migration notes

- Local IndexedDB schema version 1 → 2:
  - `attachments` (key: `id`): metadata, caption, `sha256`, and the image
    thumbnail as an ArrayBuffer plus its MIME type, indexed by `vehicle_id`,
    `entity_type` + `entity_id`, `sha256`, and `created_at`.
  - `attachment_files` (key: `sha256`): the sanitized, processed bytes as an
    ArrayBuffer plus their MIME type, shared by identical content.
- No backend table, Alembic revision, or OpenAPI change.
- Invariants: one metadata row per attachment; a blob is removed only when no
  metadata row references its hash; the blob size matches `size_bytes`; MIME
  is from the allowlist; the parent link is one of vehicle, fill-up, or
  maintenance.
- ADR 0017 covers the local store. Stage 2 needs a new ADR for synced blob
  storage, quotas, and access pruning.
- `pdf.js`, the HEIC WASM decoder, and the ZIP implementation are lazy-loaded
  so they do not change the shell bundle. The HEIC decoder is chosen from
  small, no-network options at implementation time.

## Verification

- Unit: magic-byte sniffing; SHA-256; dedupe and last-reference cleanup;
  per-file and total caps; storage thresholds; schema migration v1 → v2;
  manifest serialization and a ZIP export/restore round trip.
- Component: attach flow, processed preview, Full HD switch, caption, PDF
  attachment, Records filters/delete, and the mocked image pipeline. The
  canvas, `createImageBitmap`, and HEIC decoder are mocked where jsdom cannot
  provide them.
- Browser/PWA manual: EXIF/GPS/camera removal from a tagged JPEG, Full HD
  output at 1440 × 1920, HEIC conversion, the image and canvas PDF viewers,
  the Settings storage warnings, and a backup export → clear data → restore
  round trip. Still to check on real iOS and Android hardware: camera capture,
  persistent-storage prompts, and save-permission denial.
- Build: image, HEIC, PDF, and ZIP code is lazy-loaded; the main shell bundle
  stays separate, the viewer chunks are excluded from the install precache
  and cached on first use, and no remote attachment URLs appear.

## Open questions

- Stage 2 (synced blob storage and access pruning) needs its own ADR. Whether
  Records later includes attachment-less records or becomes a tab can be
  revisited once the library ships.
- Linking a local workspace to an account currently leaves its attachments in
  the local recovery copy; copying them into the account workspace is a
  follow-up.
- True chunked backup streaming (building no archive in memory) is a follow-up;
  stage 1 caps a full backup at 250 MB and falls back to per-vehicle ZIPs.
