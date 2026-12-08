"""Allow a specific due date on reminders.

Revision ID: 0008_reminder_due_on
Revises: 0007_reminders
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_reminder_due_on"
down_revision: str | None = "0007_reminders"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add due_on and allow it as an alternative to intervals."""
    with op.batch_alter_table("maintenance_reminders") as batch:
        batch.add_column(sa.Column("due_on", sa.Date(), nullable=True))
        batch.drop_constraint("ck_maintenance_reminder_has_interval", type_="check")
        batch.create_check_constraint(
            "ck_maintenance_reminder_has_trigger",
            "interval_days IS NOT NULL OR interval_km IS NOT NULL OR due_on IS NOT NULL",
        )


def downgrade() -> None:
    """Remove due_on and restore the interval-only check."""
    with op.batch_alter_table("maintenance_reminders") as batch:
        batch.drop_constraint("ck_maintenance_reminder_has_trigger", type_="check")
        batch.create_check_constraint(
            "ck_maintenance_reminder_has_interval",
            "interval_days IS NOT NULL OR interval_km IS NOT NULL",
        )
        batch.drop_column("due_on")
