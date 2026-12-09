"""Maintenance record endpoints nested under vehicles."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.access import get_vehicle_access, require_write
from app.auth import get_current_user
from app.db import get_session
from app.models import MaintenanceItem, MaintenanceRecord, MaintenanceRecordService, User
from app.schemas import (
    MaintenanceRecordCreate,
    MaintenanceRecordList,
    MaintenanceRecordRead,
    MaintenanceRecordUpdate,
)

router = APIRouter(prefix="/api/v1/vehicles", tags=["maintenance"])

SessionDependency = Annotated[Session, Depends(get_session)]
UserDependency = Annotated[User, Depends(get_current_user)]


def _record_cost(cost: float | None, items: list[dict]) -> float | None:
    """Default or validate the record total against its items."""
    if not items:
        return cost
    expected = round(sum(item["cost"] for item in items), 2)
    if cost is None:
        return expected
    if abs(cost - expected) > 0.011:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Maintenance cost must equal the sum of its items.",
        )
    return cost


def _get_record(session: Session, vehicle_id: UUID, record_id: UUID) -> MaintenanceRecord:
    """Return a maintenance record scoped to ``vehicle_id`` or raise a 404."""
    record = session.get(MaintenanceRecord, record_id)
    if record is None or record.vehicle_id != vehicle_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Maintenance record not found",
        )
    return record


@router.get("/{vehicle_id}/maintenance", response_model=MaintenanceRecordList)
def list_maintenance(
    vehicle_id: UUID, user: UserDependency, session: SessionDependency
) -> MaintenanceRecordList:
    """List a vehicle's maintenance records, newest first."""
    get_vehicle_access(session, user, vehicle_id)
    entries = session.scalars(
        select(MaintenanceRecord)
        .where(MaintenanceRecord.vehicle_id == vehicle_id)
        .order_by(
            MaintenanceRecord.performed_at.desc(),
            MaintenanceRecord.odometer_km.desc(),
            MaintenanceRecord.created_at.desc(),
        )
    )
    return MaintenanceRecordList(items=list(entries))


@router.post(
    "/{vehicle_id}/maintenance",
    response_model=MaintenanceRecordRead,
    status_code=status.HTTP_201_CREATED,
)
def create_maintenance(
    vehicle_id: UUID,
    payload: MaintenanceRecordCreate,
    user: UserDependency,
    session: SessionDependency,
) -> MaintenanceRecord:
    """Create a maintenance record, idempotent when an id is supplied."""
    require_write(get_vehicle_access(session, user, vehicle_id))
    data = payload.model_dump()
    record_id = data.pop("id", None)
    items = data.pop("items", [])
    service_types = data.pop("service_types", [])
    data["cost"] = _record_cost(data.get("cost"), items)
    if record_id is not None:
        existing = session.get(MaintenanceRecord, record_id)
        if existing is not None:
            if existing.vehicle_id != vehicle_id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Maintenance record not found",
                )
            return existing
    record = MaintenanceRecord(
        vehicle_id=vehicle_id,
        **data,
        items=[MaintenanceItem(name=item["name"], cost=item["cost"]) for item in items],
        services=[
            MaintenanceRecordService(service_type=service_type) for service_type in service_types
        ],
    )
    if record_id is not None:
        record.id = record_id
    session.add(record)
    session.commit()
    session.refresh(record)
    return record


@router.patch(
    "/{vehicle_id}/maintenance/{record_id}",
    response_model=MaintenanceRecordRead,
)
def update_maintenance(
    vehicle_id: UUID,
    record_id: UUID,
    payload: MaintenanceRecordUpdate,
    user: UserDependency,
    session: SessionDependency,
) -> MaintenanceRecord:
    """Apply a partial update to a maintenance record."""
    require_write(get_vehicle_access(session, user, vehicle_id))
    record = _get_record(session, vehicle_id, record_id)
    changes = payload.model_dump(exclude_unset=True)
    items_provided = "items" in changes
    items = changes.pop("items", None) or []
    service_types_provided = "service_types" in changes
    service_types = changes.pop("service_types", None)

    if items_provided:
        cost = changes.get("cost", record.cost)
        effective = _record_cost(cost, items)
        if effective is not None:
            changes["cost"] = effective
        record.items = [MaintenanceItem(name=item["name"], cost=item["cost"]) for item in items]

    primary = changes.get("service_type", record.service_type)
    if service_types_provided:
        ordered = [primary, *(value for value in (service_types or []) if value != primary)]
        record.services = [
            MaintenanceRecordService(service_type=service_type) for service_type in ordered
        ]
    elif "service_type" in changes and all(
        service.service_type != primary for service in record.services
    ):
        record.services.append(MaintenanceRecordService(service_type=primary))

    for field, value in changes.items():
        setattr(record, field, value)
    session.commit()
    session.refresh(record)
    return record


@router.delete(
    "/{vehicle_id}/maintenance/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
def delete_maintenance(
    vehicle_id: UUID,
    record_id: UUID,
    user: UserDependency,
    session: SessionDependency,
) -> Response:
    """Delete a maintenance record."""
    require_write(get_vehicle_access(session, user, vehicle_id))
    record = _get_record(session, vehicle_id, record_id)
    session.delete(record)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
