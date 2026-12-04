# Feature briefs

A brief is a one-page statement of *what* a feature must do before
implementation starts. It is not a full design document; it exists to align
scope, capture acceptance criteria, and make API and data implications visible
early.

## When to write one

Write a brief for new user-visible behavior or domain logic — vehicles,
fill-ups, trips, authentication, imports, notifications. Small refactors, bug
fixes, and internal cleanups do not need one.

If the feature forces an architectural choice (persistence, authentication,
deployment, API shape), also write an ADR in `docs/decisions/`.

## Format

- One file per feature: `NNNN-kebab-case-title.md` (four-digit sequence).
- Copy [`template.md`](template.md) and fill it in.
- Status is **Draft**, **Ready**, **In progress**, **Shipped**, or
  **Abandoned**.
- Acceptance criteria are checkboxes and should be verifiable.
- Any API change must update `docs/openapi.yaml` in the same change.
- Keep it short — a page or two is enough.

## Index

| Brief | Status | Feature |
| --- | --- | --- |
| — | — | No feature briefs yet. |
