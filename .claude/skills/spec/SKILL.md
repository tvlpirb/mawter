---
name: spec
description: Create and maintain feature briefs in docs/specs. Use this skill whenever the user wants to plan, spec, define, scope, or start a feature — including phrases like "spec this out", "write a brief", "let's add X", "plan the X feature", "what should X do" — or wants an existing feature brief updated, completed, or marked shipped. Claude owns file creation, numbering, template filling, index updates, and link validation so the user never has to hand-edit docs/specs.
---

# Feature brief manager

You own `docs/specs/`. The user supplies intent; you do the bookkeeping and
write the brief.

## Before writing

Read:

- `docs/specs/README.md` (rules and index)
- `docs/specs/template.md` (required structure)
- every `docs/specs/NNNN-*.md` (to avoid duplicates and find the next number)
- `docs/decisions/README.md` and relevant ADRs (to link related decisions)
- `docs/openapi.yaml` when the feature touches the API

## Interview

Ask only for information you cannot infer. Use one concise round, at most four
questions. Cover:

1. The problem and who has it.
2. Goals and non-goals.
3. Observable acceptance criteria.
4. API or schema impact.

If the user is still exploring, create a Draft with explicit open questions
instead of blocking on answers.

## Create or update

- If an existing brief covers the feature, update it in place and keep its
  number and slug.
- Otherwise allocate the next zero-padded number: highest existing + 1.
- File name: `docs/specs/NNNN-kebab-case-slug.md` (ASCII, at most five words).

## Writing rules

- Follow the template headings exactly and delete unused placeholders.
- Acceptance criteria are checkboxes that someone can verify.
- Status: **Draft** by default. Use **Ready** when the user approves the
  scope, **In progress** when implementation starts, **Shipped** when
  verified, and **Abandoned** if dropped.
- API contract delta: concrete methods, paths, shapes, and status codes. State
  that `docs/openapi.yaml` is updated in the implementation change.
- Data and migration notes: tables, columns, invariants, and the Alembic
  revision plan. Write "None" when no schema change is needed.
- Link related ADRs by relative path, or write "—".
- Do not invent requirements. Put uncertainty under Open questions.

## Bookkeeping

- Add or update the row in the index table in `docs/specs/README.md`:
  `| [NNNN](NNNN-slug.md) | Status | Feature |`, newest last.
- Run `python3 scripts/check_docs.py` and fix every failure.

## Boundaries

Do not implement application code as part of this skill unless the user
explicitly asks to proceed. If they do, make sure the brief is **Ready**
first, then implement and update the brief's status and checkboxes when done.

## Report

Tell the user: file path, status, open questions, whether an ADR is needed,
and the next action.
