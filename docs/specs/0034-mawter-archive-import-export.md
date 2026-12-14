# 0034. Mawter archive import and export

- Status: Shipped
- Date: 2026-12-14
- Related ADRs: [0015 — Local-first multi-device sync](../decisions/0015-local-first-multi-device-sync.md),
  [0022 — Local-first account mode with a sync-ready bootstrap](../decisions/0022-local-first-account-mode-sync-ready-bootstrap.md)

## Problem

Settings exposes a Fuelio-compatible CSV export/import alongside a ZIP backup,
but the labels do not make the distinction clear. “Export all” and “Import CSV”
sound like Mawter’s native format even though CSV covers only vehicles and
fill-ups. Owners need an obvious, full-fidelity Mawter import/export path, with
Fuelio CSV clearly presented as a compatibility format.

## Goals

- Present a clear **Mawter archive** path that exports and imports all domain
  records and attachments.
- Show a summary of what an archive contains before importing it.
- Keep Import/Export Fuelio CSV explicitly labelled as compatibility, with a
  note that maintenance, reminders, and attachments are not included.
- Preserve existing backup compatibility and id-based merge behaviour.
- Fix duplicate fill-up updates during archive restore.

## Non-goals

- Changing the Fuelio CSV format or adding maintenance to Fuelio CSV.
- Cloud file pickers, public share links, or automatic scheduled backups.
- Importing archives created by other apps.
- Syncing settings such as theme or density across devices.
- Replacing attachments with a different transfer format.

## Acceptance criteria

- [x] Settings labels the native path **Mawter archive** and the compatibility
      path **Fuelio compatibility** / **Fuelio CSV** everywhere.
- [x] **Export Mawter archive** writes `mawter-archive-YYYY-MM-DD.zip` (with an
      optional vehicle scope suffix) containing records, attachments, and the
      existing Fuelio CSV payload.
- [x] Choosing an import file validates the archive and shows counts for
      vehicles, fill-ups, maintenance, reminders, and attachments before the
      user confirms.
- [x] Invalid, corrupt, or unsupported archives show a clear error without
      changing local data.
- [x] Confirming import merges by ID: matching records update, new records are
      added, and nothing is deleted.
- [x] Fuelio CSV export/import remains available and is described as covering
      vehicles and fill-ups only; it does not include maintenance, reminders,
      or attachments.
- [x] Existing backup archives remain importable.
- [x] Inspecting an archive does not change local data.

## API contract delta

None — archive import/export uses the existing local-first repository and
client-side ZIP handling.

## Data and migration notes

None. The archive keeps `records.json` version 1 plus the existing
`attachments.json` manifest and files; new inspection only reads metadata.

## Verification

- Unit tests for archive inspection (counts, version validation, corrupt
  input) and restored records.
- Existing backup/restore tests updated for the archive filename and duplicate
  update fix.
- Component/UI tests for the Mawter archive and Fuelio compatibility labels
  and import confirmation summary.
- Full `./scripts/check.sh`.

## Open questions

- Later, should app preferences be included in the archive as an optional
  section? They remain device-local for now.
