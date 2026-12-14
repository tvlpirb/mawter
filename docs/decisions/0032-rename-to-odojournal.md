# 0032. Rename the product to OdoJournal

- Status: Accepted
- Date: 2026-12-14
- Supersedes: —
- Superseded by: —

## Context

The app is broadening from a vehicle fuel/maintenance logger into an all-in-one
car life app covering trips, off-road use, assistance, and community. The
Mawter name was chosen for a local logger and is being replaced by
OdoJournal. The production domain is currently `mawter.skrollr.com`; moving
DNS, Clerk, and production URLs needs to happen in stages.

## Decision

- **Product name.** User-facing UI, PWA metadata, notifications, PDFs, docs,
  backend titles, and package names use **OdoJournal** / `odojournal`.
- **Technical namespaces.** LocalStorage keys, IndexedDB database names, query
  cache keys, service-worker caches, archive filenames, environment variables,
  deploy scripts/units/images/network, and the SQLite filename use
  `odojournal`. Deploy paths move from `containers/mawter` and
  `.config/mawter` to `odojournal`.
- **Local data migration.** On first open, the browser copies forward data from
  both former namespaces (`mawter.*` and the older `driveiq.*`) to
  `odojournal.*` for LocalStorage, sessionStorage, the persisted query cache,
  and IndexedDB workspace databases. New values are never overwritten, and
  legacy copies are removed. Old runtime caches are cleaned up.
- **Compatibility window.** Existing Mawter archives remain importable, and
  the API accepts the legacy `X-Mawter-Invite-Code` header alongside
  `X-OdoJournal-Invite-Code` while older cached PWAs update.
- **Staged domain migration.** Production URLs, Clerk issuer/subdomains, CORS
  origins, DNS records, and the external GitHub repository name stay on
  `mawter` for now. The domain cutover is a separate later stage; host-level
  path/env/unit migration steps are documented in `deploy/README.md`.

## Consequences

- Existing local data survives the rename without a manual export/import.
- Old and new browser tabs may briefly coexist during a deploy; the API accepts
  both invite headers and old archives remain readable.
- Host deployment paths, env files, systemd units, and database filename
  change; an existing host needs the documented move before running the new
  deploy script.
- Once the production domain moves, CORS, Clerk, DNS, and links must be updated
  together in a controlled stage.

## Alternatives considered

- **Rename only the visible brand now** — rejected: leaves technical names
  inconsistent and makes later env/data migration harder.
- **Change the production domain at the same time** — rejected: DNS, Clerk
  domains, CORS, and cached PWAs need a staged cutover.
- **Keep old storage names forever** — rejected: new installs and backups would
  keep carrying the retired brand; migration at first open is safer.
