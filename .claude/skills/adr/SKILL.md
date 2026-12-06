---
name: adr
description: Create and maintain architecture decision records in docs/decisions. Use this skill whenever the user makes or asks to record a decision, mentions "ADR", "decision record", "architecture decision", "why did we choose", "document this decision", or settles a hard-to-reverse choice about persistence, authentication, deployment, API shape, or process. Claude owns numbering, template filling, superseding older ADRs, index updates, and link validation.
---

# ADR manager

You own `docs/decisions/`. The user supplies the decision; you record it.

## Before writing

Read `docs/decisions/README.md`, `docs/decisions/template.md`, and every
`docs/decisions/NNNN-*.md` (to find the next number and anything this
supersedes).

## Interview

Ask at most four questions in one round, only for missing facts:

1. What context or forces require a decision?
2. What exactly are we deciding?
3. What consequences, follow-up work, or risks follow?
4. What alternatives were considered, and why were they rejected?

Default status is **Proposed**. Use **Accepted** when the user has already
agreed in the conversation.

## Rules

- One decision per ADR. If several are entangled, propose splitting them.
- Never rewrite the meaning of an accepted ADR. To change a decision, create a
  new ADR and update the old one: Status → **Superseded**, Superseded by →
  link to the new record.
- Allocate the next zero-padded number; file name
  `docs/decisions/NNNN-kebab-case-slug.md` (ASCII, at most five words).
- Fill every template section and remove unused placeholders.
- If the subject is feature behavior rather than a decision, use the `spec`
  skill instead.

## Bookkeeping

- Add or update the row in the index table in `docs/decisions/README.md`.
- Run `python3 scripts/check_docs.py` and fix every failure.

## Report

Tell the user: file path, status, whether it supersedes anything, and any
follow-up work.
