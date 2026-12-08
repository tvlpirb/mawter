"""Add maintenance line items.

Revision ID: 0009_maintenance_items
Revises: 0008_reminder_due_on
Create Date: 2026-12-09
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_maintenance_items"
down_revision: str | None = "0008_reminder_due_on"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the maintenance_items table."""
    op.create_table(
        "maintenance_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("record_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("cost", sa.Float(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("cost >= 0", name="ck_maintenance_item_cost_non_negative"),
        sa.ForeignKeyConstraint(["record_id"], ["maintenance_records.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_maintenance_items_record", "maintenance_items", ["record_id"])


def downgrade() -> None:
    """Drop the maintenance_items table."""
    op.drop_index("ix_maintenance_items_record", table_name="maintenance_items")
    op.drop_table("maintenance_items")
