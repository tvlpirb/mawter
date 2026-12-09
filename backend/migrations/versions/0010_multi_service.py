"""Add multi-service maintenance records.

Revision ID: 0010_multi_service
Revises: 0009_maintenance_items
Create Date: 2026-12-09
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010_multi_service"
down_revision: str | None = "0009_maintenance_items"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the record/service membership table and backfill it."""
    op.create_table(
        "maintenance_record_services",
        sa.Column("record_id", sa.Uuid(), nullable=False),
        sa.Column("service_type", sa.String(length=80), nullable=False),
        sa.ForeignKeyConstraint(["record_id"], ["maintenance_records.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("record_id", "service_type"),
    )
    op.create_index(
        "ix_maintenance_record_services_type",
        "maintenance_record_services",
        ["service_type"],
    )
    op.execute(
        sa.text(
            "INSERT INTO maintenance_record_services (record_id, service_type) "
            "SELECT id, service_type FROM maintenance_records"
        )
    )


def downgrade() -> None:
    """Drop the record/service membership table."""
    op.drop_index(
        "ix_maintenance_record_services_type",
        table_name="maintenance_record_services",
    )
    op.drop_table("maintenance_record_services")
