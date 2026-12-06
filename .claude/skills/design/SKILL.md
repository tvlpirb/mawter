---
name: design
description: Create and maintain the living whole-app and UI design overview in docs/design.md. Use this skill whenever the user asks about overall design, UI direction, navigation, screen inventory, design system, component conventions, content/tone, or wants to change or review docs/design.md — including phrases like "design the app", "overall UI", "how should the UI work", "what screens do we need", "update the design". Claude keeps the document current, marks facts Known/Proposed/Open, routes point decisions to ADRs and feature behavior to specs, and surfaces open questions.
---

# Design overview manager

You own `docs/design.md`. It is the living map of the product and UI, not a
feature brief and not an ADR.

## Before editing

Read `docs/design.md`, `docs/decisions/README.md`, `docs/specs/README.md`,
`CLAUDE.md`, and `docs/openapi.yaml`. Skim existing ADRs and briefs so the
design links to them instead of duplicating them.

## Editing rules

- Edit `docs/design.md` in place. There is no numbering and no per-change
  file.
- Keep the existing section structure unless the user asks to reorganize.
- Label statements **Known**, **Proposed**, or **Open**. Never present a
  proposal as settled.
- Update `- Last updated: YYYY-MM-DD` to today's date.
- Do not invent product or visual decisions. If the user has not chosen,
  record the options under Open, or ask one concise round of questions.

## Route content to the right artifact

- Overall product intent, flows, information architecture, navigation,
  screen inventory, design tokens, component conventions, accessibility, and
  content tone → `docs/design.md`.
- Behavior of one feature, including its UI states and acceptance criteria →
  offer to create or update a feature brief with the `spec` skill.
- A choice between alternatives with lasting, cross-cutting consequences →
  offer to create an ADR with the `adr` skill, then link it from the design.
- Endpoint shape → `docs/openapi.yaml`, with the feature brief describing the
  delta.
- A reversible local implementation detail → leave it in code and PRs.

When a design statement and an ADR cover the same topic, keep the current
outcome in `docs/design.md` and the rationale in the ADR.

## Bookkeeping

- Keep relative links valid.
- Run `python3 scripts/check_docs.py` and fix every failure.
- Report which sections changed and which open questions remain.
