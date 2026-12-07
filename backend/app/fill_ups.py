"""Fill-up endpoints nested under vehicles."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.access import get_vehicle_access, require_write
from app.auth import get_current_user
from app.db import get_session
from app.models import FillUp, User
from app.schemas import FillUpCreate, FillUpList, FillUpRead, FillUpUpdate

router = APIRouter(prefix="/api/v1/vehicles", tags=["fill-ups"])

SessionDependency = Annotated[Session, Depends(get_session)]
UserDependency = Annotated[User, Depends(get_current_user)]


def _get_fill_up(session: Session, vehicle_id: UUID, fill_up_id: UUID) -> FillUp:
    """Return a fill-up scoped to ``vehicle_id`` or raise a 404."""
    fill_up = session.get(FillUp, fill_up_id)
    if fill_up is None or fill_up.vehicle_id != vehicle_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fill-up not found")
    return fill_up


def _assert_odometer_ordering(
    session: Session,
    vehicle_id: UUID,
    *,
    exclude_id: UUID | None,
    filled_at: datetime,
    odometer_km: float,
) -> None:
    """Reject an odometer that breaks the vehicle's time/odometer ordering."""
    entries = list(
        session.scalars(
            select(FillUp)
            .where(FillUp.vehicle_id == vehicle_id)
            .order_by(FillUp.filled_at, FillUp.odometer_km)
        )
    )

    predecessor = None
    successor = None
    for entry in entries:
        if entry.id == exclude_id:
            continue
        key = (entry.filled_at, entry.odometer_km)
        if key == (filled_at, odometer_km):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A fill-up with this date and odometer already exists.",
            )
        if key < (filled_at, odometer_km):
            predecessor = entry
        else:
            successor = entry
            break

    if predecessor is not None and odometer_km <= predecessor.odometer_km:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Odometer must be greater than the previous fill-up's odometer.",
        )
    if successor is not None and odometer_km >= successor.odometer_km:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Odometer must be less than the next fill-up's odometer.",
        )


@router.get("/{vehicle_id}/fill-ups", response_model=FillUpList)
def list_fill_ups(vehicle_id: UUID, user: UserDependency, session: SessionDependency) -> FillUpList:
    """List a vehicle's fill-ups, newest first."""
    get_vehicle_access(session, user, vehicle_id)
    entries = session.scalars(
        select(FillUp)
        .where(FillUp.vehicle_id == vehicle_id)
        .order_by(FillUp.filled_at.desc(), FillUp.odometer_km.desc())
    )
    return FillUpList(items=list(entries))


@router.post(
    "/{vehicle_id}/fill-ups",
    response_model=FillUpRead,
    status_code=status.HTTP_201_CREATED,
)
def create_fill_up(
    vehicle_id: UUID,
    payload: FillUpCreate,
    user: UserDependency,
    session: SessionDependency,
) -> FillUp:
    """Create a fill-up, returning the existing one when its id is supplied."""
    require_write(get_vehicle_access(session, user, vehicle_id))
    data = payload.model_dump()
    fill_up_id = data.pop("id", None)
    if fill_up_id is not None:
        existing = session.get(FillUp, fill_up_id)
        if existing is not None:
            if existing.vehicle_id != vehicle_id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Fill-up not found"
                )
            return existing
    _assert_odometer_ordering(
        session,
        vehicle_id,
        exclude_id=None,
        filled_at=payload.filled_at,
        odometer_km=payload.odometer_km,
    )
    fill_up = FillUp(vehicle_id=vehicle_id, **data)
    if fill_up_id is not None:
        fill_up.id = fill_up_id
    session.add(fill_up)
    session.commit()
    session.refresh(fill_up)
    return fill_up


@router.patch("/{vehicle_id}/fill-ups/{fill_up_id}", response_model=FillUpRead)
def update_fill_up(
    vehicle_id: UUID,
    fill_up_id: UUID,
    payload: FillUpUpdate,
    user: UserDependency,
    session: SessionDependency,
) -> FillUp:
    """Apply a partial update to a fill-up."""
    require_write(get_vehicle_access(session, user, vehicle_id))
    fill_up = _get_fill_up(session, vehicle_id, fill_up_id)

    changes = payload.model_dump(exclude_unset=True)
    filled_at: datetime = changes.get("filled_at", fill_up.filled_at)
    odometer_km: float = changes.get("odometer_km", fill_up.odometer_km)
    _assert_odometer_ordering(
        session,
        vehicle_id,
        exclude_id=fill_up.id,
        filled_at=filled_at,
        odometer_km=odometer_km,
    )

    for field, value in changes.items():
        setattr(fill_up, field, value)
    session.commit()
    session.refresh(fill_up)
    return fill_up


@router.delete(
    "/{vehicle_id}/fill-ups/{fill_up_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
def delete_fill_up(
    vehicle_id: UUID,
    fill_up_id: UUID,
    user: UserDependency,
    session: SessionDependency,
) -> Response:
    """Delete a fill-up."""
    require_write(get_vehicle_access(session, user, vehicle_id))
    fill_up = _get_fill_up(session, vehicle_id, fill_up_id)
    session.delete(fill_up)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
