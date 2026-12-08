"""Add maintenance reminders.

Revision ID: 0007_reminders
Revises: 0006_maintenance
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_reminders"
down_revision: str | None = "0006_maintenance"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the maintenance_reminders table."""
    op.create_table(
        "maintenance_reminders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("service_type", sa.String(length=80), nullable=False),
        sa.Column("interval_days", sa.Integer(), nullable=True),
        sa.Column("interval_km", sa.Float(), nullable=True),
        sa.Column("baseline_at", sa.Date(), nullable=False),
        sa.Column("baseline_odometer_km", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "interval_days IS NULL OR interval_days > 0",
            name="ck_maintenance_reminder_days_positive",
        ),
        sa.CheckConstraint(
            "interval_km IS NULL OR interval_km > 0",
            name="ck_maintenance_reminder_km_positive",
        ),
        sa.CheckConstraint(
            "interval_days IS NOT NULL OR interval_km IS NOT NULL",
            name="ck_maintenance_reminder_has_interval",
        ),
        sa.CheckConstraint(
            "baseline_odometer_km IS NULL OR baseline_odometer_km >= 0",
            name="ck_maintenance_reminder_baseline_odometer",
        ),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("vehicle_id", "service_type", name="uq_maintenance_reminder_service"),
    )
    op.create_index(
        "ix_maintenance_reminders_vehicle",
        "maintenance_reminders",
        ["vehicle_id"],
    )


def downgrade() -> None:
    """Drop the maintenance_reminders table."""
    op.drop_index("ix_maintenance_reminders_vehicle", table_name="maintenance_reminders")
    op.drop_table("maintenance_reminders")
