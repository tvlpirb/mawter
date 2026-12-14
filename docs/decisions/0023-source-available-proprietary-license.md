# 0023. Source-available proprietary licensing

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

The repository had no `LICENSE` file and no license metadata in the frontend or
backend manifests. Without an explicit grant, default copyright applied: the
code was visible on the hosting service, but nobody had permission to copy,
modify, or use it, and the project had no stated commercial terms.

The owner intends to commercialize OdoJournal. That requires retaining the
commercial rights, the ability to stop publishing source, and the ability to
license future versions under different terms. An OSI open-source license would
grant everyone the right to use, modify, and redistribute the code, including
commercially. A copyleft license would also require derivative works to remain
open, which conflicts with a later closed or commercial model.

The repository also includes third-party components with their own licenses,
notably the CC-BY-4.0 vehicle models in `frontend/public/models/` and the
dependency tree. Those licenses cannot be overridden by a project license.

## Decision

Adopt the **OdoJournal Source-Available License, Version 1.0** at the repository
root (`LICENSE`). It is a proprietary, source-available license, not an
open-source license.

- It grants everyone permission to read and study the source, run the Software
  for personal, non-commercial use, and modify it privately for that use.
- It prohibits redistribution, publishing, sublicensing, and any commercial
  use, including internal business use and hosted services. Modified versions
  must stay private.
- The Licensor retains all commercial rights, may offer separate commercial
  licenses, and may stop publishing the source or change the terms of future
  versions. The license is not copyleft and creates no obligation to publish
  source, updates, or future versions.
- Third-Party Components are explicitly carved out and remain governed by
  their own licenses (see `THIRD_PARTY_NOTICES.md` and the license files beside
  the assets).
- `frontend/package.json` points to the repository license with
  `SEE LICENSE IN ../LICENSE`; `backend/pyproject.toml` records a proprietary
  license note. `README.md` explains the source-available status, and
  `CONTRIBUTING.md` grants the inbound rights needed to keep relicensing and
  commercial options open.
- No per-file SPDX headers are added; the root `LICENSE` governs the repository
  unless a file or directory states otherwise.

## Consequences

- The code can be viewed and used personally for free, while commercial use
  requires a separate agreement with the copyright holder.
- The owner can keep future versions closed, relicense them, or sell commercial
  terms without a copyleft obligation.
- The license is custom, so it has no OSI approval or standard SPDX identifier;
  hosting and tooling will show it as "Other" or a proprietary license. It
  needs legal review, and its enforceability depends on the applicable
  jurisdiction.
- A public repository can still be forked through the host's UI. The license
  forbids redistribution, but enforcement may require a takedown or legal
  action; disabling forks or making the repository private reduces that risk.
- External contributions require the inbound grant in `CONTRIBUTING.md` (or a
  signed CLA). Without that grant, a contributor's code could not be
  relicensed or sold.
- Third-party components remain available under their own licenses, including
  the CC-BY-4.0 models, and their attributions must stay intact.

## Alternatives considered

- **MIT or Apache-2.0** — rejected: both permit commercial use, modification,
  and redistribution by anyone, which removes the owner's commercial edge.
- **GPL or AGPL** — rejected: copyleft requires source disclosure for
  derivatives and prevents closing or relicensing future versions.
- **PolyForm Strict 1.0.0** — the closest standard source-available license,
  but it forbids making changes even for private personal use, which the owner
  wants to allow.
- **Business Source License 1.1** — rejected: it converts to an open-source
  license on a change date, conflicting with the option to stay closed.
- **Elastic License 2.0** — rejected: it permits redistribution and
  modification and only restricts providing the software as a managed service.
- **All rights reserved with no license, or a private repository** — rejected:
  neither grants the viewing and personal-use permissions the owner wants.
