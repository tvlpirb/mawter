"""Vehicle ownership and access checks (ADR 0012).

Access is always derived from the signed-in user; client-supplied ids are never
trusted as ownership. A vehicle the user cannot access returns 404 rather than
403 so its existence is not revealed.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, status
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import User, Vehicle, VehicleMember

SessionDependency = Annotated[Session, Depends(get_session)]


@dataclass(frozen=True)
class VehicleAccess:
    """A vehicle together with the current user's effective role."""

    vehicle: Vehicle
    role: str  # "owner", "editor", or "viewer"

    @property
    def can_write(self) -> bool:
        """Whether the user may change the vehicle or its fill-ups."""
        return self.role in ("owner", "editor")

    @property
    def is_owner(self) -> bool:
        """Whether the user owns the vehicle (can delete and share it)."""
        return self.role == "owner"


def accessible_vehicles_query(user: User):
    """Restrict a vehicle query to live vehicles the user owns or shares."""
    member_vehicle_ids = select(VehicleMember.vehicle_id).where(VehicleMember.user_id == user.id)
    return select(Vehicle).where(
        Vehicle.deleted_at.is_(None),
        or_(Vehicle.owner_id == user.id, Vehicle.id.in_(member_vehicle_ids)),
    )


def get_vehicle_access(session: Session, user: User, vehicle_id: UUID) -> VehicleAccess:
    """Return the vehicle and the user's role, or raise 404.

    A tombstoned vehicle is treated as absent so every read and write path
    hides it; sync learns about the deletion through an access reset.
    """
    vehicle = session.get(Vehicle, vehicle_id)
    if vehicle is None or vehicle.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
    if vehicle.owner_id == user.id:
        return VehicleAccess(vehicle=vehicle, role="owner")

    member = session.get(VehicleMember, (vehicle_id, user.id))
    if member is not None:
        return VehicleAccess(vehicle=vehicle, role=member.role)

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")


def bump_user_access_versions(session: Session, user_ids: set[UUID]) -> None:
    """Increment the access version for each user whose scope changed."""
    if not user_ids:
        return
    session.execute(
        update(User).where(User.id.in_(user_ids)).values(access_version=User.access_version + 1)
    )


def vehicle_access_user_ids(session: Session, vehicle: Vehicle) -> set[UUID]:
    """The owner and every member who can see a vehicle's records."""
    user_ids = set(
        session.scalars(select(VehicleMember.user_id).where(VehicleMember.vehicle_id == vehicle.id))
    )
    if vehicle.owner_id is not None:
        user_ids.add(vehicle.owner_id)
    return user_ids


def bump_vehicle_access_versions(session: Session, vehicle: Vehicle) -> None:
    """Signal an access-scope change to every device that can see a vehicle."""
    bump_user_access_versions(session, vehicle_access_user_ids(session, vehicle))


def require_write(access: VehicleAccess) -> VehicleAccess:
    """Reject the request unless the user may modify the vehicle."""
    if not access.can_write:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to change this vehicle.",
        )
    return access


def require_owner(access: VehicleAccess) -> VehicleAccess:
    """Reject the request unless the user owns the vehicle."""
    if not access.is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the owner may do this.",
        )
    return access
