---
name: docs-check
description: Validate the repository's design overview, decision records, and feature briefs. Use this skill after creating or editing anything in docs/design.md, docs/decisions, or docs/specs, before finishing a change that touches those files, or whenever the user asks to check the docs, indexes, numbering, or links. Claude should run the checker and fix failures rather than only reporting them.
---

# Docs checker

Run the deterministic checker from the repository root:

```bash
python3 scripts/check_docs.py
```

It verifies:

- `docs/design.md` exists and carries a `- Last updated:` date,
- four-digit sequential numbering and kebab-case file names,
- a valid `- Status:` line in every record,
- every record is present in its directory index,
- every relative Markdown link in `README.md`, `CLAUDE.md`, and `docs/`
  resolves.

Fix every failure in the source document or index, then re-run until it
passes. Do not silence a failure by deleting an index row or a record.
