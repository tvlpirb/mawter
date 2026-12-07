"""Vehicle endpoints: list, create, read, update, archive, restore, delete."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.access import (
    accessible_vehicles_query,
    get_vehicle_access,
    require_owner,
    require_write,
)
from app.auth import get_current_user
from app.db import get_session
from app.models import User, Vehicle
from app.schemas import (
    VehicleCreate,
    VehicleList,
    VehicleRead,
    VehicleStatusFilter,
    VehicleUpdate,
)

router = APIRouter(prefix="/api/v1/vehicles", tags=["vehicles"])

SessionDependency = Annotated[Session, Depends(get_session)]
UserDependency = Annotated[User, Depends(get_current_user)]


@router.get("", response_model=VehicleList)
def list_vehicles(
    user: UserDependency,
    session: SessionDependency,
    state: Annotated[VehicleStatusFilter, Query(alias="status")] = VehicleStatusFilter.active,
) -> VehicleList:
    """List the user's accessible vehicles, most recently updated first."""
    statement = accessible_vehicles_query(user)
    if state is VehicleStatusFilter.active:
        statement = statement.where(Vehicle.archived_at.is_(None))
    elif state is VehicleStatusFilter.archived:
        statement = statement.where(Vehicle.archived_at.is_not(None))
    statement = statement.order_by(Vehicle.updated_at.desc(), Vehicle.name.asc())
    return VehicleList(items=list(session.scalars(statement)))


@router.post("", response_model=VehicleRead, status_code=status.HTTP_201_CREATED)
def create_vehicle(
    payload: VehicleCreate, user: UserDependency, session: SessionDependency
) -> Vehicle:
    """Create a vehicle owned by the current user.

    Supplying an id makes the create idempotent for offline replays. A replay
    for another user's id returns 404 rather than leaking the record.
    """
    data = payload.model_dump()
    vehicle_id = data.pop("id", None)
    if vehicle_id is not None:
        existing = session.get(Vehicle, vehicle_id)
        if existing is not None:
            if existing.owner_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found"
                )
            return existing
    vehicle = Vehicle(owner_id=user.id, **data)
    if vehicle_id is not None:
        vehicle.id = vehicle_id
    session.add(vehicle)
    session.commit()
    session.refresh(vehicle)
    return vehicle


@router.get("/{vehicle_id}", response_model=VehicleRead)
def get_vehicle(vehicle_id: UUID, user: UserDependency, session: SessionDependency) -> Vehicle:
    """Return one vehicle the user can access."""
    return get_vehicle_access(session, user, vehicle_id).vehicle


@router.patch("/{vehicle_id}", response_model=VehicleRead)
def update_vehicle(
    vehicle_id: UUID,
    payload: VehicleUpdate,
    user: UserDependency,
    session: SessionDependency,
) -> Vehicle:
    """Apply a partial update to a vehicle (owner or editor)."""
    access = require_write(get_vehicle_access(session, user, vehicle_id))
    vehicle = access.vehicle
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(vehicle, field, value)
    session.commit()
    session.refresh(vehicle)
    return vehicle


@router.post("/{vehicle_id}/archive", response_model=VehicleRead)
def archive_vehicle(vehicle_id: UUID, user: UserDependency, session: SessionDependency) -> Vehicle:
    """Archive a vehicle (owner or editor). Idempotent."""
    vehicle = require_write(get_vehicle_access(session, user, vehicle_id)).vehicle
    if vehicle.archived_at is None:
        vehicle.archived_at = datetime.now(UTC)
        session.commit()
        session.refresh(vehicle)
    return vehicle


@router.post("/{vehicle_id}/restore", response_model=VehicleRead)
def restore_vehicle(vehicle_id: UUID, user: UserDependency, session: SessionDependency) -> Vehicle:
    """Restore an archived vehicle (owner or editor). Idempotent."""
    vehicle = require_write(get_vehicle_access(session, user, vehicle_id)).vehicle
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
def delete_vehicle(vehicle_id: UUID, user: UserDependency, session: SessionDependency) -> Response:
    """Permanently delete an archived vehicle; owners only."""
    access = require_owner(get_vehicle_access(session, user, vehicle_id))
    vehicle = access.vehicle
    if vehicle.archived_at is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archive the vehicle before permanently deleting it.",
        )
    session.delete(vehicle)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
