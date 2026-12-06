"""Add fill-ups.

Revision ID: 0003_fill_ups
Revises: 0002_vehicles
Create Date: 2026-12-06
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_fill_ups"
down_revision: str | None = "0002_vehicles"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the fill_ups table and its list index."""
    op.create_table(
        "fill_ups",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("odometer_km", sa.Float(), nullable=False),
        sa.Column("volume_l", sa.Float(), nullable=False),
        sa.Column("is_partial", sa.Boolean(), nullable=False),
        sa.Column("station", sa.String(length=80), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("odometer_km >= 0", name="ck_fill_ups_odometer_non_negative"),
        sa.CheckConstraint("volume_l > 0", name="ck_fill_ups_volume_positive"),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_fill_ups_vehicle_date_odometer",
        "fill_ups",
        ["vehicle_id", "date", "odometer_km"],
    )


def downgrade() -> None:
    """Drop the fill_ups table and its index."""
    op.drop_index("ix_fill_ups_vehicle_date_odometer", table_name="fill_ups")
    op.drop_table("fill_ups")
