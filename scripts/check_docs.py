#!/usr/bin/env python3
"""Validate docs/design.md, docs/decisions, and docs/specs.

Checks:
- The design overview exists and carries a ``Last updated`` date.
- Record file names use NNNN-kebab-case.md with unique, contiguous numbers.
- Every record has a valid ``- Status:`` line.
- Every record appears in its directory's README index.
- Every relative Markdown link in README.md, CLAUDE.md, and docs/ resolves.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"

ADR_STATUSES = {"Proposed", "Accepted", "Superseded", "Deprecated"}
SPEC_STATUSES = {"Draft", "Ready", "In progress", "Shipped", "Abandoned"}

RECORD_RE = re.compile(r"^(\d{4})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$")
LINK_RE = re.compile(r"\[[^\]]*\]\(([^)]+)\)")
STATUS_RE = re.compile(r"^- Status:\s*(.+?)\s*$", re.MULTILINE)
LAST_UPDATED_RE = re.compile(r"^- Last updated: \d{4}-\d{2}-\d{2}$", re.MULTILINE)


def check_design(errors: list[str]) -> None:
    design = DOCS / "design.md"
    if not design.exists():
        errors.append("docs/design.md: missing")
        return

    text = design.read_text(encoding="utf-8")
    if not LAST_UPDATED_RE.search(text):
        errors.append("docs/design.md: missing '- Last updated: YYYY-MM-DD'")


def display(path: Path) -> str:
    return str(path.relative_to(ROOT))


def check_records(
    directory: Path, allowed_statuses: set[str], errors: list[str]
) -> None:
    label = display(directory)
    readme = directory / "README.md"
    if not readme.exists():
        errors.append(f"{label}: missing README.md")
        return

    index_targets = {
        target
        for target in LINK_RE.findall(readme.read_text(encoding="utf-8"))
        if target.endswith(".md")
    }

    numbers: dict[int, str] = {}
    for path in sorted(directory.glob("*.md")):
        if path.name == "README.md" or path.name == "template.md":
            continue
        match = RECORD_RE.match(path.name)
        if not match:
            errors.append(
                f"{display(path)}: name must match NNNN-kebab-case.md"
            )
            continue

        number = int(match.group(1))
        if number in numbers:
            errors.append(
                f"{display(path)}: duplicate number {number:04d} "
                f"(also {numbers[number]})"
            )
        numbers[number] = path.name

        text = path.read_text(encoding="utf-8")
        lines = text.splitlines()
        expected_title = f"# {number:04d}."
        if not lines or not lines[0].startswith(expected_title):
            errors.append(
                f"{display(path)}: title must start with '{expected_title}'"
            )

        status_match = STATUS_RE.search(text)
        if not status_match:
            errors.append(f"{display(path)}: missing '- Status:' line")
        elif status_match.group(1) not in allowed_statuses:
            allowed = ", ".join(sorted(allowed_statuses))
            errors.append(
                f"{display(path)}: status '{status_match.group(1)}' "
                f"is not one of: {allowed}"
            )

        if path.name not in index_targets:
            errors.append(
                f"{display(readme)}: missing index row for {path.name}"
            )

    if numbers:
        missing = sorted(set(range(1, max(numbers) + 1)) - set(numbers))
        if missing:
            joined = ", ".join(f"{number:04d}" for number in missing)
            errors.append(f"{label}: missing record numbers {joined}")


def check_links(errors: list[str]) -> None:
    files = [ROOT / "README.md", ROOT / "CLAUDE.md"]
    files.extend(sorted(DOCS.rglob("*.md")))

    for path in files:
        if not path.exists():
            errors.append(f"{display(path)}: file does not exist")
            continue
        text = path.read_text(encoding="utf-8")
        for raw_target in LINK_RE.findall(text):
            target = raw_target.strip()
            if target.startswith("<") and target.endswith(">"):
                target = target[1:-1]
            if not target or target.startswith(("#", "/", "http://", "https://", "mailto:")):
                continue
            # Drop an optional link title: (path "title").
            target = target.split("#", 1)[0].split()[0]
            if not target:
                continue
            resolved = (path.parent / target).resolve()
            if not resolved.exists():
                errors.append(f"{display(path)}: broken link '{raw_target}'")


def main() -> int:
    errors: list[str] = []
    check_design(errors)
    check_records(DOCS / "decisions", ADR_STATUSES, errors)
    check_records(DOCS / "specs", SPEC_STATUSES, errors)
    check_links(errors)

    if errors:
        print("docs check failed:", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1

    print("docs check passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
