"""Add vehicles.

Revision ID: 0002_vehicles
Revises: 0001_baseline
Create Date: 2026-12-04
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_vehicles"
down_revision: str | None = "0001_baseline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the vehicles table and its list indexes."""
    op.create_table(
        "vehicles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("make", sa.String(length=80), nullable=False),
        sa.Column("model", sa.String(length=80), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("license_plate", sa.String(length=32), nullable=True),
        sa.Column("starting_odometer_km", sa.Float(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("year >= 1886", name="ck_vehicles_year_min"),
        sa.CheckConstraint(
            "starting_odometer_km IS NULL OR starting_odometer_km >= 0",
            name="ck_vehicles_odometer_non_negative",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_vehicles_archived_at", "vehicles", ["archived_at"])
    op.create_index("ix_vehicles_updated_at", "vehicles", ["updated_at"])


def downgrade() -> None:
    """Drop the vehicles table and its indexes."""
    op.drop_index("ix_vehicles_updated_at", table_name="vehicles")
    op.drop_index("ix_vehicles_archived_at", table_name="vehicles")
    op.drop_table("vehicles")
