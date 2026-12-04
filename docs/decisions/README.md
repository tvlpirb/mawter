# Architecture decision records

Short records of decisions that shape the repository. Each ADR captures the
context, the decision, and its consequences so future changes can see *why*
things are the way they are.

## When to write one

Write an ADR when a choice is:

- hard to reverse (data model, persistence, auth, deployment, API shape),
- likely to be questioned later, or
- a constraint on future work (for example, keeping `/health` top-level).

Routine implementation does not need an ADR. When in doubt, prefer a short
record over a long discussion.

## Format

- One file per decision: `NNNN-kebab-case-title.md` (four-digit sequence).
- Copy [`template.md`](template.md), fill it in, and add it to the index below.
- Status is one of **Proposed**, **Accepted**, **Superseded**, **Deprecated**.
- Never rewrite the meaning of an accepted ADR. Supersede it with a new one.
- Keep it short — a page is usually enough.

## Index

| ADR | Status | Decision |
| --- | --- | --- |
| [0001](0001-adopt-decision-records.md) | Accepted | Adopt ADRs and feature briefs |
| [0002](0002-installable-pwa-shell.md) | Accepted | Installable PWA shell |
