"""Add notification preferences and web-push subscriptions.

Revision ID: 0015_notifications
Revises: 0014_deleted_accounts
Create Date: 2026-12-12

Portable: new user columns and one new table (ADR 0031).
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0015_notifications"
down_revision: str | None = "0014_deleted_accounts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add digest preferences and the push-subscription table."""
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column(
                "notification_timezone",
                sa.String(length=64),
                nullable=False,
                server_default="UTC",
            )
        )
        batch.add_column(
            sa.Column(
                "notification_hour",
                sa.Integer(),
                nullable=False,
                server_default="8",
            )
        )
        batch.add_column(
            sa.Column(
                "notify_due",
                sa.Boolean(),
                nullable=False,
                server_default=sa.true(),
            )
        )
        batch.add_column(
            sa.Column(
                "notify_weekly",
                sa.Boolean(),
                nullable=False,
                server_default=sa.true(),
            )
        )
        batch.add_column(
            sa.Column(
                "email_notifications",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch.add_column(sa.Column("last_digest_on", sa.Date(), nullable=True))
        batch.add_column(sa.Column("last_weekly_on", sa.Date(), nullable=True))
        batch.create_check_constraint(
            "ck_users_notification_hour",
            "notification_hour >= 0 AND notification_hour <= 23",
        )

    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh", sa.Text(), nullable=False),
        sa.Column("auth", sa.Text(), nullable=False),
        sa.Column("user_agent", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_success_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("failure_count", sa.Integer(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("endpoint", name="uq_push_subscriptions_endpoint"),
    )
    op.create_index(
        "ix_push_subscriptions_user",
        "push_subscriptions",
        ["user_id"],
    )


def downgrade() -> None:
    """Drop the push-subscription table and digest preferences."""
    op.drop_index("ix_push_subscriptions_user", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("ck_users_notification_hour", type_="check")
        batch.drop_column("last_weekly_on")
        batch.drop_column("last_digest_on")
        batch.drop_column("email_notifications")
        batch.drop_column("notify_weekly")
        batch.drop_column("notify_due")
        batch.drop_column("notification_hour")
        batch.drop_column("notification_timezone")
