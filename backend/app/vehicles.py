"""Vehicle endpoints: list, create, read, update, archive, restore, delete."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import Vehicle
from app.schemas import (
    VehicleCreate,
    VehicleList,
    VehicleRead,
    VehicleStatusFilter,
    VehicleUpdate,
)

router = APIRouter(prefix="/api/v1/vehicles", tags=["vehicles"])

SessionDependency = Annotated[Session, Depends(get_session)]


def _get_vehicle(session: Session, vehicle_id: UUID) -> Vehicle:
    """Return a vehicle or raise a 404."""
    vehicle = session.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
    return vehicle


@router.get("", response_model=VehicleList)
def list_vehicles(
    session: SessionDependency,
    state: Annotated[VehicleStatusFilter, Query(alias="status")] = VehicleStatusFilter.active,
) -> VehicleList:
    """List vehicles filtered by archive state, most recently updated first."""
    statement = select(Vehicle)
    if state is VehicleStatusFilter.active:
        statement = statement.where(Vehicle.archived_at.is_(None))
    elif state is VehicleStatusFilter.archived:
        statement = statement.where(Vehicle.archived_at.is_not(None))
    statement = statement.order_by(Vehicle.updated_at.desc(), Vehicle.name.asc())
    return VehicleList(items=list(session.scalars(statement)))


@router.post("", response_model=VehicleRead, status_code=status.HTTP_201_CREATED)
def create_vehicle(payload: VehicleCreate, session: SessionDependency) -> Vehicle:
    """Create a vehicle, returning the existing one when its id is supplied."""
    data = payload.model_dump()
    vehicle_id = data.pop("id", None)
    if vehicle_id is not None:
        existing = session.get(Vehicle, vehicle_id)
        if existing is not None:
            return existing
    vehicle = Vehicle(**data)
    if vehicle_id is not None:
        vehicle.id = vehicle_id
    session.add(vehicle)
    session.commit()
    session.refresh(vehicle)
    return vehicle


@router.get("/{vehicle_id}", response_model=VehicleRead)
def get_vehicle(vehicle_id: UUID, session: SessionDependency) -> Vehicle:
    """Return one vehicle."""
    return _get_vehicle(session, vehicle_id)


@router.patch("/{vehicle_id}", response_model=VehicleRead)
def update_vehicle(vehicle_id: UUID, payload: VehicleUpdate, session: SessionDependency) -> Vehicle:
    """Apply a partial update to a vehicle."""
    vehicle = _get_vehicle(session, vehicle_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(vehicle, field, value)
    session.commit()
    session.refresh(vehicle)
    return vehicle


@router.post("/{vehicle_id}/archive", response_model=VehicleRead)
def archive_vehicle(vehicle_id: UUID, session: SessionDependency) -> Vehicle:
    """Archive a vehicle. Idempotent."""
    vehicle = _get_vehicle(session, vehicle_id)
    if vehicle.archived_at is None:
        vehicle.archived_at = datetime.now(UTC)
        session.commit()
        session.refresh(vehicle)
    return vehicle


@router.post("/{vehicle_id}/restore", response_model=VehicleRead)
def restore_vehicle(vehicle_id: UUID, session: SessionDependency) -> Vehicle:
    """Restore an archived vehicle. Idempotent."""
    vehicle = _get_vehicle(session, vehicle_id)
    if vehicle.archived_at is not None:
        vehicle.archived_at = None
        session.commit()
        session.refresh(vehicle)
    return vehicle


@router.delete(
    "/{vehicle_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
def delete_vehicle(vehicle_id: UUID, session: SessionDependency) -> Response:
    """Permanently delete an archived vehicle and everything it owns."""
    vehicle = _get_vehicle(session, vehicle_id)
    if vehicle.archived_at is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archive the vehicle before permanently deleting it.",
        )
    session.delete(vehicle)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
