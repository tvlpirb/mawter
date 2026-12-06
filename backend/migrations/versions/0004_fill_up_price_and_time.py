"""Rename fill_ups.date to filled_at and add price_per_liter.

The fill_ups table is empty (the resource shipped with no rows), so the
migration recreates it with the new shape rather than attempting a
dialect-specific column rename.

Revision ID: 0004_fill_up_price_and_time
Revises: 0003_fill_ups
Create Date: 2026-12-06
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_fill_up_price_and_time"
down_revision: str | None = "0003_fill_ups"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Recreate fill_ups with filled_at (datetime) and price_per_liter."""
    op.drop_table("fill_ups")
    op.create_table(
        "fill_ups",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("filled_at", sa.DateTime(), nullable=False),
        sa.Column("odometer_km", sa.Float(), nullable=False),
        sa.Column("volume_l", sa.Float(), nullable=False),
        sa.Column("price_per_liter", sa.Float(), nullable=False),
        sa.Column("is_partial", sa.Boolean(), nullable=False),
        sa.Column("station", sa.String(length=80), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("odometer_km >= 0", name="ck_fill_ups_odometer_non_negative"),
        sa.CheckConstraint("volume_l > 0", name="ck_fill_ups_volume_positive"),
        sa.CheckConstraint("price_per_liter > 0", name="ck_fill_ups_price_positive"),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_fill_ups_vehicle_filled_at_odometer",
        "fill_ups",
        ["vehicle_id", "filled_at", "odometer_km"],
    )


def downgrade() -> None:
    """Restore the original fill_ups shape (date column, no price)."""
    op.drop_index("ix_fill_ups_vehicle_filled_at_odometer", table_name="fill_ups")
    op.drop_table("fill_ups")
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
