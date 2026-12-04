# 0001. Adopt ADRs and feature briefs

- Status: Accepted
- Date: 2026-12-04
- Supersedes: —
- Superseded by: —

## Context

The walking skeleton used OpenSpec to gate changes. In practice the CLI
workflow, its directory layout, and `openspec validate` added more ceremony
than value for a single-user project: OpenSpec was never initialized in the
repository, and the decisions that mattered (database, API contract, PWA)
needed a durable written trail, not a tool-managed task list.

The repository already has two strong written artifacts: `CLAUDE.md` for
working conventions and `docs/openapi.yaml` as the hand-written API contract.
What was missing is a lightweight place for *why* decisions were made and
*what* a feature must do before code exists.

## Decision

Use two kinds of short Markdown documents, with no external tooling:

- **ADRs** in `docs/decisions/` for architecture and process decisions. One
  file per decision, numbered, immutable once accepted.
- **Feature briefs** in `docs/specs/` for new domain behavior. A brief states
  the problem, scope, acceptance criteria, and API contract delta before
  implementation starts.

Both are reviewed through the normal pull-request flow. `docs/openapi.yaml`
remains the source of truth for the HTTP contract.

## Consequences

- Decisions are searchable in the repository and reviewable in pull requests.
- There is no CLI to install and no generated state to keep in sync.
- The team must remember to write briefs and ADRs; pull-request review is the
  enforcement point.
- Superseding a decision means adding a new ADR rather than rewriting history.
- OpenSpec is no longer referenced by the repository.

## Alternatives considered

- **Keep OpenSpec** — rejected: the validation workflow was not adopted in
  the repository and slowed down small changes.
- **GitHub Issues only** — rejected: useful for tracking, but issues are not
  versioned with the code and can be edited or lost.
- **Pull-request descriptions only** — rejected: decisions become hard to find
  once a pull request is merged.
