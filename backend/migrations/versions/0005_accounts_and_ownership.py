"""Add accounts, vehicle ownership, and sharing.

Revision ID: 0005_accounts
Revises: 0004_fill_up_price_and_time
Create Date: 2026-12-07

``vehicles.owner_id`` is nullable here so legacy rows survive the upgrade; the
API claims them for the first account that signs in (ADR 0012). A later
revision can make the column non-null once every row is owned.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_accounts"
down_revision: str | None = "0004_fill_up_price_and_time"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create users and vehicle_members, and add vehicles.owner_id."""
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("provider_subject", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("display_name", sa.String(length=120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("provider_subject", name="uq_users_provider_subject"),
        sa.UniqueConstraint("email", name="uq_users_email"),
    )

    # SQLite cannot add a foreign key with plain ALTER; batch mode recreates
    # the table, which works on SQLite and stays valid on PostgreSQL.
    with op.batch_alter_table("vehicles") as batch:
        batch.add_column(sa.Column("owner_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key(
            "fk_vehicles_owner_id_users",
            "users",
            ["owner_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch.create_index("ix_vehicles_owner_id", ["owner_id"])

    op.create_table(
        "vehicle_members",
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "role IN ('editor', 'viewer')",
            name="ck_vehicle_members_role",
        ),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("vehicle_id", "user_id", name="pk_vehicle_members"),
    )
    op.create_index("ix_vehicle_members_user_id", "vehicle_members", ["user_id"])


def downgrade() -> None:
    """Remove sharing and ownership."""
    op.drop_index("ix_vehicle_members_user_id", table_name="vehicle_members")
    op.drop_table("vehicle_members")
    op.drop_index("ix_vehicles_owner_id", table_name="vehicles")
    op.drop_constraint("fk_vehicles_owner_id_users", "vehicles", type_="foreignkey")
    op.drop_column("vehicles", "owner_id")
    op.drop_table("users")
