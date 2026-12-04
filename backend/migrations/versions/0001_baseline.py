"""Baseline: establishes the migration chain.

No domain tables exist in the walking skeleton.

Revision ID: 0001_baseline
Revises:
Create Date: 2026-12-04
"""

from __future__ import annotations

from collections.abc import Sequence

revision: str = "0001_baseline"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the baseline schema (empty)."""


def downgrade() -> None:
    """Drop the baseline schema (nothing to drop)."""
