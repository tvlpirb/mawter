"""SQLAlchemy models for domain resources."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow() -> datetime:
    """Return the current time as an aware UTC datetime."""
    return datetime.now(UTC)


class Base(DeclarativeBase):
    """Declarative base for all domain models."""


class Vehicle(Base):
    """A vehicle owned by the single driveIQ user.

    Future vehicle-owned tables must declare a foreign key to ``vehicles`` with
    ``ondelete="CASCADE"``; permanent vehicle deletion cascades (ADR 0004).
    """

    __tablename__ = "vehicles"
    __table_args__ = (
        CheckConstraint("year >= 1886", name="ck_vehicles_year_min"),
        CheckConstraint(
            "starting_odometer_km IS NULL OR starting_odometer_km >= 0",
            name="ck_vehicles_odometer_non_negative",
        ),
        Index("ix_vehicles_archived_at", "archived_at"),
        Index("ix_vehicles_updated_at", "updated_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    make: Mapped[str] = mapped_column(String(80), nullable=False)
    model: Mapped[str] = mapped_column(String(80), nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    license_plate: Mapped[str | None] = mapped_column(String(32), nullable=True)
    starting_odometer_km: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )


class FillUp(Base):
    """A fuel fill-up owned by a vehicle.

    Permanent vehicle deletion cascades here via the foreign key (ADR 0004).
    """

    __tablename__ = "fill_ups"
    __table_args__ = (
        CheckConstraint("odometer_km >= 0", name="ck_fill_ups_odometer_non_negative"),
        CheckConstraint("volume_l > 0", name="ck_fill_ups_volume_positive"),
        CheckConstraint("price_per_liter > 0", name="ck_fill_ups_price_positive"),
        Index(
            "ix_fill_ups_vehicle_filled_at_odometer",
            "vehicle_id",
            "filled_at",
            "odometer_km",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    vehicle_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=False
    )
    filled_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    odometer_km: Mapped[float] = mapped_column(Float, nullable=False)
    volume_l: Mapped[float] = mapped_column(Float, nullable=False)
    price_per_liter: Mapped[float] = mapped_column(Float, nullable=False)
    is_partial: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    station: Mapped[str | None] = mapped_column(String(80), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )
