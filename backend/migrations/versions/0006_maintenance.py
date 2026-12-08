"""Add maintenance records.

Revision ID: 0006_maintenance
Revises: 0005_accounts
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_maintenance"
down_revision: str | None = "0005_accounts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the maintenance_records table."""
    op.create_table(
        "maintenance_records",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("service_type", sa.String(length=80), nullable=False),
        sa.Column("performed_at", sa.Date(), nullable=False),
        sa.Column("odometer_km", sa.Float(), nullable=False),
        sa.Column("cost", sa.Float(), nullable=True),
        sa.Column("vendor", sa.String(length=80), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("odometer_km >= 0", name="ck_maintenance_odometer_non_negative"),
        sa.CheckConstraint("cost IS NULL OR cost >= 0", name="ck_maintenance_cost_non_negative"),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_maintenance_vehicle_performed",
        "maintenance_records",
        ["vehicle_id", "performed_at"],
    )


def downgrade() -> None:
    """Drop the maintenance_records table."""
    op.drop_index("ix_maintenance_vehicle_performed", table_name="maintenance_records")
    op.drop_table("maintenance_records")
