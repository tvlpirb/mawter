"""Add server attachment storage and per-user quotas.

Revision ID: 0012_attachment_storage
Revises: 0011_sync_foundation
Create Date: 2026-12-10

Portable: ADD COLUMN plus a new table and indexes. Content bytes live on the
filesystem by SHA-256 (ADR 0025); only metadata is stored here.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012_attachment_storage"
down_revision: str | None = "0011_sync_foundation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFAULT_QUOTA_BYTES = 50 * 1024 * 1024


def upgrade() -> None:
    """Add user quota/sync columns and the attachment metadata table."""
    op.add_column(
        "users",
        sa.Column(
            "attachment_quota_bytes",
            sa.BigInteger(),
            nullable=False,
            server_default=str(DEFAULT_QUOTA_BYTES),
        ),
    )
    op.add_column(
        "users",
        sa.Column("last_sync_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "attachments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("entity_type", sa.String(length=16), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=100), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("caption", sa.String(length=200), nullable=True),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("size_bytes >= 0", name="ck_attachments_size_non_negative"),
        sa.CheckConstraint(
            "entity_type IN ('vehicle', 'fill_up', 'maintenance')",
            name="ck_attachments_entity_type",
        ),
        sa.CheckConstraint(
            "kind IN ('receipt', 'invoice', 'document', 'photo')",
            name="ck_attachments_kind",
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_attachments_owner_id", "attachments", ["owner_id"])
    op.create_index("ix_attachments_vehicle_id", "attachments", ["vehicle_id"])
    op.create_index("ix_attachments_entity", "attachments", ["entity_type", "entity_id"])
    op.create_index("ix_attachments_sha256", "attachments", ["sha256"])
    op.create_index("ix_attachments_revision", "attachments", ["revision"])


def downgrade() -> None:
    """Remove the attachment table and user quota/sync columns."""
    op.drop_table("attachments")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("last_sync_at")
        batch.drop_column("attachment_quota_bytes")
