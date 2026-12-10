"""Record deleted provider subjects to block token re-provisioning.

Revision ID: 0014_deleted_accounts
Revises: 0013_registration_invites
Create Date: 2026-12-10

Portable: one new table (ADR 0028).
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_deleted_accounts"
down_revision: str | None = "0013_registration_invites"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the deleted-account tombstone table."""
    op.create_table(
        "deleted_accounts",
        sa.Column("provider_subject", sa.String(length=255), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("provider_subject"),
    )


def downgrade() -> None:
    """Drop the deleted-account tombstone table."""
    op.drop_table("deleted_accounts")
