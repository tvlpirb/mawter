"""Add the sync foundation: revisions, tombstones, conflicts, quarantine.

Revision ID: 0011_sync_foundation
Revises: 0010_multi_service
Create Date: 2026-12-10

Portable: only ``ALTER TABLE ... ADD COLUMN``, new tables, indexes, and a
batch-altered reminder constraint (no SQLite-only DDL). Existing rows get
unique revisions in a deterministic order and the counter is seeded past them.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011_sync_foundation"
down_revision: str | None = "0010_multi_service"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SYNCED_TABLES = (
    "vehicles",
    "fill_ups",
    "maintenance_records",
    "maintenance_reminders",
)


def upgrade() -> None:
    """Add revisions, tombstones, quarantine, conflicts, and access versions."""
    for table in SYNCED_TABLES:
        op.add_column(
            table,
            sa.Column("revision", sa.Integer(), nullable=False, server_default="0"),
        )
        op.add_column(
            table,
            sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        )

    op.add_column(
        "fill_ups",
        sa.Column("quarantined_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "fill_ups",
        sa.Column("quarantine_reason", sa.Text(), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("access_version", sa.Integer(), nullable=False, server_default="0"),
    )

    op.create_index("ix_vehicles_revision", "vehicles", ["revision"])
    op.create_index("ix_fill_ups_revision", "fill_ups", ["revision"])
    op.create_index("ix_fill_ups_vehicle_revision", "fill_ups", ["vehicle_id", "revision"])
    op.create_index("ix_maintenance_revision", "maintenance_records", ["revision"])
    op.create_index(
        "ix_maintenance_vehicle_revision",
        "maintenance_records",
        ["vehicle_id", "revision"],
    )
    op.create_index("ix_maintenance_reminders_revision", "maintenance_reminders", ["revision"])
    op.create_index(
        "ix_maintenance_reminders_vehicle_revision",
        "maintenance_reminders",
        ["vehicle_id", "revision"],
    )

    op.create_table(
        "sync_counter",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("value", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "sync_operations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("operation_id", sa.Uuid(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "operation_id", name="uq_sync_operations_user_op"),
    )
    op.create_index(
        "ix_sync_operations_user_created",
        "sync_operations",
        ["user_id", "created_at"],
    )
    op.create_table(
        "sync_conflicts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("entity", sa.String(length=16), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(length=16), nullable=False),
        sa.Column("base_revision", sa.Integer(), nullable=True),
        sa.Column("server_revision", sa.Integer(), nullable=True),
        sa.Column("server_deleted", sa.Boolean(), nullable=False),
        sa.Column("incoming_deleted", sa.Boolean(), nullable=False),
        sa.Column("server_payload", sa.JSON(), nullable=True),
        sa.Column("incoming_payload", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(length=8), nullable=False),
        sa.Column("resolution", sa.String(length=8), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_sync_conflicts_user_resolved",
        "sync_conflicts",
        ["user_id", "resolved_at"],
    )
    op.create_index(
        "ix_sync_conflicts_entity",
        "sync_conflicts",
        ["entity", "entity_id"],
    )
    op.create_index(
        "uq_sync_conflicts_open",
        "sync_conflicts",
        ["user_id", "entity", "entity_id"],
        unique=True,
        sqlite_where=sa.text("status = 'open'"),
        postgresql_where=sa.text("status = 'open'"),
    )

    # Only one live reminder per vehicle/service; tombstones do not collide.
    with op.batch_alter_table("maintenance_reminders") as batch:
        batch.drop_constraint("uq_maintenance_reminder_service", type_="unique")
    op.create_index(
        "uq_maintenance_reminder_service_active",
        "maintenance_reminders",
        ["vehicle_id", "service_type"],
        unique=True,
        sqlite_where=sa.text("deleted_at IS NULL"),
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    _backfill_revisions()


def _backfill_revisions() -> None:
    """Give every existing row a unique revision in a deterministic order."""
    bind = op.get_bind()
    metadata = sa.MetaData()
    tables = {name: sa.Table(name, metadata, autoload_with=bind) for name in SYNCED_TABLES}

    rows: list[tuple[object, int, object, str]] = []
    for order, (name, table) in enumerate(tables.items()):
        for row in bind.execute(sa.select(table.c.id, table.c.created_at)):
            rows.append((row.created_at, order, row.id, name))
    rows.sort(key=lambda entry: (entry[0], entry[1], str(entry[2])))

    for value, (_, _, row_id, name) in enumerate(rows, start=1):
        table = tables[name]
        bind.execute(table.update().where(table.c.id == row_id).values(revision=value))

    counter = sa.table(
        "sync_counter",
        sa.column("id", sa.Integer()),
        sa.column("value", sa.Integer()),
    )
    bind.execute(counter.insert().values(id=1, value=len(rows)))


def downgrade() -> None:
    """Remove the sync foundation."""
    op.drop_index(
        "uq_maintenance_reminder_service_active",
        table_name="maintenance_reminders",
    )
    with op.batch_alter_table("maintenance_reminders") as batch:
        batch.create_unique_constraint(
            "uq_maintenance_reminder_service", ["vehicle_id", "service_type"]
        )

    op.drop_index("uq_sync_conflicts_open", table_name="sync_conflicts")
    op.drop_index("ix_sync_conflicts_entity", table_name="sync_conflicts")
    op.drop_index("ix_sync_conflicts_user_resolved", table_name="sync_conflicts")
    op.drop_table("sync_conflicts")
    op.drop_index("ix_sync_operations_user_created", table_name="sync_operations")
    op.drop_table("sync_operations")
    op.drop_table("sync_counter")

    op.drop_index(
        "ix_maintenance_reminders_vehicle_revision",
        table_name="maintenance_reminders",
    )
    op.drop_index("ix_maintenance_reminders_revision", table_name="maintenance_reminders")
    op.drop_index("ix_maintenance_vehicle_revision", table_name="maintenance_records")
    op.drop_index("ix_maintenance_revision", table_name="maintenance_records")
    op.drop_index("ix_fill_ups_vehicle_revision", table_name="fill_ups")
    op.drop_index("ix_fill_ups_revision", table_name="fill_ups")
    op.drop_index("ix_vehicles_revision", table_name="vehicles")

    op.drop_column("users", "access_version")
    op.drop_column("fill_ups", "quarantine_reason")
    op.drop_column("fill_ups", "quarantined_at")
    for table in SYNCED_TABLES:
        op.drop_column(table, "deleted_at")
        op.drop_column(table, "revision")
