"""Incremental sync protocol: pull, batch push, and conflict resolution.

The server owns revisions, tombstones, conflicts, quarantine, and per-user
access versions (ADR 0018). Existing REST CRUD remains for online use and
account linking; this module is the multi-device path.

Request handling is transactional per batch with a savepoint per operation:

- the operation id is claimed in the outer transaction before any work;
- each operation applies inside its own savepoint so a rejected or conflicting
  operation does not roll back earlier operations in the batch;
- an unexpected error rolls back the whole batch, which is always safe to
  retry because claims and results commit together.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ValidationError
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.access import (
    accessible_vehicles_query,
    bump_vehicle_access_versions,
)
from app.auth import get_current_user
from app.db import get_session
from app.fill_ups import _live_fill_ups, _sequence_violation
from app.models import (
    FillUp,
    MaintenanceItem,
    MaintenanceRecord,
    MaintenanceRecordService,
    MaintenanceReminder,
    SyncConflict,
    SyncOperation,
    User,
    Vehicle,
    VehicleMember,
    utcnow,
)
from app.revisions import next_revision
from app.schemas import (
    ConflictChoice,
    ConflictResolution,
    ConflictResolveRequest,
    FillUpRead,
    MaintenanceRecordRead,
    MaintenanceReminderRead,
    SyncAction,
    SyncChange,
    SyncConflictRead,
    SyncEntity,
    SyncFillUpPayload,
    SyncMaintenancePayload,
    SyncOperationResult,
    SyncPullResponse,
    SyncPushRequest,
    SyncPushResponse,
    SyncReminderPayload,
    SyncResolvedSummary,
    SyncResultStatus,
    SyncVehiclePayload,
    VehicleRead,
)
from app.schemas import (
    SyncOperation as SyncOperationRequest,
)

router = APIRouter(prefix="/api/v1/sync", tags=["sync"])

SessionDependency = Annotated[Session, Depends(get_session)]
UserDependency = Annotated[User, Depends(get_current_user)]

PULL_LIMIT_DEFAULT = 500
PULL_LIMIT_MAX = 1000
PUSH_MAX_BYTES = 1_000_000
RETENTION_DAYS = 30

ENTITY_MODELS: dict[SyncEntity, type] = {
    SyncEntity.vehicle: Vehicle,
    SyncEntity.fill_up: FillUp,
    SyncEntity.maintenance: MaintenanceRecord,
    SyncEntity.reminder: MaintenanceReminder,
}
READ_SCHEMAS: dict[SyncEntity, type[BaseModel]] = {
    SyncEntity.vehicle: VehicleRead,
    SyncEntity.fill_up: FillUpRead,
    SyncEntity.maintenance: MaintenanceRecordRead,
    SyncEntity.reminder: MaintenanceReminderRead,
}
SNAPSHOT_SCHEMAS: dict[SyncEntity, type[BaseModel]] = {
    SyncEntity.vehicle: SyncVehiclePayload,
    SyncEntity.fill_up: SyncFillUpPayload,
    SyncEntity.maintenance: SyncMaintenancePayload,
    SyncEntity.reminder: SyncReminderPayload,
}

QUARANTINE_ORDER_MESSAGE = "This fill-up breaks the odometer order."


class _Reject(Exception):
    """A per-operation rejection that maps to a ``rejected`` result."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class _ConflictSignal(Exception):
    """A per-operation conflict; the server row is left unchanged."""

    def __init__(self, *, incoming_payload: dict[str, Any] | None) -> None:
        super().__init__("conflict")
        self.incoming_payload = incoming_payload


# ---------------------------------------------------------------------------
# Serialization helpers
# ---------------------------------------------------------------------------


def _entity_payload(entity: SyncEntity, obj: object | None) -> dict[str, Any] | None:
    """The canonical API representation of a live record."""
    if obj is None:
        return None
    return READ_SCHEMAS[entity].model_validate(obj).model_dump(mode="json")


def _snapshot(entity: SyncEntity, obj: object) -> dict[str, Any]:
    """The canonical mutable-field snapshot used for comparison and storage."""
    value = SNAPSHOT_SCHEMAS[entity].model_validate(obj, from_attributes=True)
    _normalize_payload(value)
    return value.model_dump(mode="json")


def _validate_payload(entity: SyncEntity, payload: dict[str, Any] | None) -> BaseModel:
    if payload is None:
        raise _Reject("validation_failed", "A full record payload is required.")
    try:
        value = SNAPSHOT_SCHEMAS[entity].model_validate(payload)
    except ValidationError as error:
        first = error.errors()[0]
        message = str(first.get("msg", "Invalid record"))
        raise _Reject("validation_failed", message) from error
    _normalize_payload(value)
    return value


def _normalize_payload(value: BaseModel) -> None:
    """Fill or check a maintenance cost against its items before comparison."""
    if isinstance(value, SyncMaintenancePayload) and value.items:
        expected = round(sum(item.cost for item in value.items), 2)
        if value.cost is None:
            value.cost = expected
        elif abs(value.cost - expected) > 0.011:
            raise _Reject(
                "validation_failed",
                "Maintenance cost must equal the sum of its items.",
            )


def _retention_cutoff() -> datetime:
    return utcnow() - timedelta(days=RETENTION_DAYS)


def _parse_cursor(cursor: str | None) -> int | None:
    """Return a numeric cursor, or ``None`` when absent or invalid."""
    if cursor is None:
        return None
    try:
        value = int(cursor)
    except TypeError, ValueError:
        return None
    return value if value >= 0 else None


def _scope_ids(session: Session, user: User) -> set[UUID]:
    statement = accessible_vehicles_query(user).with_only_columns(Vehicle.id)
    return set(session.scalars(statement))


def _conflict_read(conflict: SyncConflict) -> SyncConflictRead:
    return SyncConflictRead.model_validate(conflict)


def _result(
    op: SyncOperationRequest,
    result_status: SyncResultStatus,
    *,
    record: dict[str, Any] | None = None,
    revision: int | None = None,
    conflict: SyncConflict | None = None,
    code: str | None = None,
    message: str | None = None,
) -> SyncOperationResult:
    return SyncOperationResult(
        operation_id=op.operation_id,
        entity=op.entity,
        entity_id=op.entity_id,
        status=result_status,
        code=code,
        message=message,
        record=record,
        revision=revision,
        conflict=_conflict_read(conflict) if conflict is not None else None,
    )


def _applied(
    op: SyncOperationRequest, obj: object | None, revision: int | None
) -> SyncOperationResult:
    return _result(
        op,
        SyncResultStatus.applied,
        record=_entity_payload(op.entity, obj),
        revision=revision,
    )


def _duplicate(op: SyncOperationRequest, obj: object | None) -> SyncOperationResult:
    return _result(
        op,
        SyncResultStatus.duplicate,
        record=_entity_payload(op.entity, obj),
        revision=getattr(obj, "revision", None),
    )


# ---------------------------------------------------------------------------
# Access helpers
# ---------------------------------------------------------------------------


def _vehicle_for_write(
    session: Session,
    user: User,
    vehicle_id: UUID,
    *,
    owner_only: bool = False,
) -> Vehicle:
    """Return a live vehicle the user may write, or reject the operation."""
    vehicle = session.get(Vehicle, vehicle_id)
    if vehicle is None or vehicle.deleted_at is not None:
        raise _Reject("access_revoked", "This vehicle is not available to your account.")
    if vehicle.owner_id == user.id:
        return vehicle
    member = session.get(VehicleMember, (vehicle_id, user.id))
    if member is None or member.role == "viewer":
        raise _Reject("access_revoked", "You do not have write access to this vehicle.")
    if owner_only:
        raise _Reject("access_revoked", "Only the owner may do this.")
    return vehicle


def _vehicle_for_conflict(session: Session, user: User, vehicle_id: UUID) -> Vehicle:
    """Authorize a write that may surface a conflict, including a tombstone.

    Access is checked before the tombstone so a non-member cannot distinguish
    a deleted vehicle from a live one. Editors can surface a conflict, but
    resolution still restricts resurrection to the owner.
    """
    vehicle = session.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise _Reject("missing_record", "The record no longer exists.")
    if vehicle.owner_id == user.id:
        return vehicle
    member = session.get(VehicleMember, (vehicle_id, user.id))
    if member is None or member.role == "viewer":
        raise _Reject("access_revoked", "You do not have write access to this vehicle.")
    return vehicle


def _resolve_vehicle_for_write(session: Session, user: User, vehicle_id: UUID) -> Vehicle:
    """Write access for conflict review, including tombstoned vehicles."""
    vehicle = session.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
    if vehicle.owner_id == user.id:
        return vehicle
    member = session.get(VehicleMember, (vehicle_id, user.id))
    if member is None or member.role not in ("owner", "editor"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have write access to this vehicle.",
        )
    return vehicle


def _vehicle_id_for(session: Session, user: User, op: SyncOperationRequest) -> UUID:
    if op.entity is SyncEntity.vehicle:
        return op.entity_id
    if op.vehicle_id is None:
        raise _Reject("validation_failed", "vehicle_id is required for this entity.")
    return op.vehicle_id


# ---------------------------------------------------------------------------
# Conflicts
# ---------------------------------------------------------------------------


def _server_record_visible(
    session: Session, user: User, entity: SyncEntity, server: object
) -> bool:
    """Whether the caller may read the server row a conflict would snapshot."""
    vehicle_id = server.id if entity is SyncEntity.vehicle else getattr(server, "vehicle_id", None)
    if vehicle_id is None:
        return False
    vehicle = session.get(Vehicle, vehicle_id)
    if vehicle is None:
        return False
    if vehicle.owner_id == user.id:
        return True
    return session.get(VehicleMember, (vehicle_id, user.id)) is not None


def _store_conflict(
    session: Session,
    user: User,
    op: SyncOperationRequest,
    signal: _ConflictSignal,
) -> SyncConflict:
    """Create or update the open conflict for this record.

    Only rows the caller can already read are snapshotted. A conflict is
    surfaced back through ``push`` and ``pull``, so copying an inaccessible
    record into ``server_payload`` would leak another account's data.
    """
    server = session.get(ENTITY_MODELS[op.entity], op.entity_id)
    vehicle_id = op.vehicle_id if op.entity is not SyncEntity.vehicle else op.entity_id
    visible = server is not None and _server_record_visible(session, user, op.entity, server)
    server_payload = None
    if visible and server.deleted_at is None:
        try:
            server_payload = _snapshot(op.entity, server)
        except _Reject:
            # A legacy row can violate a derived invariant; never turn a
            # conflict into a 500 or roll back the whole push batch.
            server_payload = None
    server_deleted = bool(visible and server is not None and server.deleted_at is not None)
    server_revision = server.revision if visible else None

    conflict = session.scalar(
        select(SyncConflict).where(
            SyncConflict.user_id == user.id,
            SyncConflict.entity == op.entity.value,
            SyncConflict.entity_id == op.entity_id,
            SyncConflict.status == "open",
        )
    )
    if conflict is None:
        conflict = SyncConflict(
            user_id=user.id,
            entity=op.entity.value,
            entity_id=op.entity_id,
            vehicle_id=vehicle_id,
            action=op.action.value,
            base_revision=op.base_revision,
            server_revision=server_revision,
            server_deleted=server_deleted,
            incoming_deleted=op.action is SyncAction.delete,
            server_payload=server_payload,
            incoming_payload=signal.incoming_payload,
        )
        session.add(conflict)
    else:
        conflict.vehicle_id = vehicle_id
        conflict.action = op.action.value
        conflict.base_revision = op.base_revision
        conflict.server_revision = server_revision
        conflict.server_deleted = server_deleted
        conflict.incoming_deleted = op.action is SyncAction.delete
        conflict.server_payload = server_payload
        conflict.incoming_payload = signal.incoming_payload
    session.flush()
    return conflict


# ---------------------------------------------------------------------------
# Push: apply one operation
# ---------------------------------------------------------------------------


def _existing_result(
    session: Session,
    entity: SyncEntity,
    entity_id: UUID,
    incoming: dict[str, Any],
    op: SyncOperationRequest,
) -> SyncOperationResult:
    """Classify a create against an existing record."""
    existing = session.get(ENTITY_MODELS[entity], entity_id)
    if existing is None:  # pragma: no cover - caller checked
        raise _Reject("missing_record", "The record no longer exists.")
    if existing.deleted_at is not None:
        raise _ConflictSignal(incoming_payload=incoming)
    if _snapshot(entity, existing) == incoming:
        return _duplicate(op, existing)
    raise _ConflictSignal(incoming_payload=incoming)


def _apply_create(session: Session, user: User, op: SyncOperationRequest) -> SyncOperationResult:
    payload = _validate_payload(op.entity, op.payload)
    incoming = payload.model_dump(mode="json")

    if op.entity is SyncEntity.vehicle:
        existing = session.get(Vehicle, op.entity_id)
        if existing is not None:
            if existing.owner_id != user.id:
                raise _Reject("access_revoked", "This id belongs to another account.")
            return _existing_result(session, op.entity, op.entity_id, incoming, op)
        vehicle = Vehicle(
            id=op.entity_id,
            owner_id=user.id,
            revision=next_revision(session),
            **payload.model_dump(),
        )
        session.add(vehicle)
        session.flush()
        return _applied(op, vehicle, vehicle.revision)

    vehicle_id = _vehicle_id_for(session, user, op)
    vehicle = _vehicle_for_write(session, user, vehicle_id)
    existing = session.get(ENTITY_MODELS[op.entity], op.entity_id)
    if existing is not None:
        if existing.vehicle_id != vehicle_id:
            # The id belongs to a record under another vehicle. Never turn this
            # into a conflict: a conflict snapshots the server row back to the
            # caller, which would expose another account's data.
            raise _Reject("access_revoked", "This id belongs to another record.")
        return _existing_result(session, op.entity, op.entity_id, incoming, op)

    data = payload.model_dump(exclude={"items", "service_types"})
    if op.entity is SyncEntity.reminder and data.get("baseline_at") is None:
        created = vehicle.created_at
        data["baseline_at"] = created.astimezone(UTC).date() if created.tzinfo else created.date()
        if data.get("baseline_odometer_km") is None:
            data["baseline_odometer_km"] = vehicle.starting_odometer_km
    record = ENTITY_MODELS[op.entity](
        id=op.entity_id,
        vehicle_id=vehicle_id,
        revision=next_revision(session),
        **data,
    )
    if op.entity is SyncEntity.maintenance:
        record.items = [MaintenanceItem(name=item.name, cost=item.cost) for item in payload.items]
        record.services = [
            MaintenanceRecordService(service_type=service_type)
            for service_type in payload.service_types
        ]
    session.add(record)

    if op.entity is SyncEntity.reminder:
        session.flush()
        _assert_reminder_unique(session, vehicle_id, record.service_type, record.id)
    if op.entity is SyncEntity.fill_up:
        session.flush()
        violation = _sequence_violation(_live_fill_ups(session, vehicle_id))
        if violation is not None:
            record.quarantined_at = utcnow()
            record.quarantine_reason = violation
            session.flush()
            return _result(
                op,
                SyncResultStatus.quarantined,
                record=_entity_payload(op.entity, record),
                revision=record.revision,
                message=violation,
            )
    session.flush()
    return _applied(op, record, record.revision)


def _apply_update(session: Session, user: User, op: SyncOperationRequest) -> SyncOperationResult:
    payload = _validate_payload(op.entity, op.payload)
    incoming = payload.model_dump(mode="json")

    if op.entity is SyncEntity.vehicle:
        existing = session.get(Vehicle, op.entity_id)
        if existing is None:
            raise _Reject("missing_record", "The record no longer exists.")
        _vehicle_for_conflict(session, user, op.entity_id)
        if existing.deleted_at is not None:
            raise _ConflictSignal(incoming_payload=incoming)
    else:
        vehicle_id = _vehicle_id_for(session, user, op)
        _vehicle_for_write(session, user, vehicle_id)
        existing = session.get(ENTITY_MODELS[op.entity], op.entity_id)
        if existing is None or existing.vehicle_id != vehicle_id:
            raise _Reject("missing_record", "The record no longer exists.")
    if existing.deleted_at is not None:
        raise _ConflictSignal(incoming_payload=incoming)
    if _snapshot(op.entity, existing) == incoming:
        return _duplicate(op, existing)
    if op.base_revision != existing.revision:
        raise _ConflictSignal(incoming_payload=incoming)

    _apply_fields(existing, payload)
    existing.revision = next_revision(session)
    existing.updated_at = utcnow()
    session.flush()

    if op.entity is SyncEntity.reminder:
        _assert_reminder_unique(session, existing.vehicle_id, existing.service_type, existing.id)
    if op.entity is SyncEntity.fill_up:
        violation = _sequence_violation(_live_fill_ups(session, existing.vehicle_id))
        if violation is not None:
            existing.quarantined_at = utcnow()
            existing.quarantine_reason = violation
            session.flush()
            return _result(
                op,
                SyncResultStatus.quarantined,
                record=_entity_payload(op.entity, existing),
                revision=existing.revision,
                message=violation,
            )
        existing.quarantined_at = None
        existing.quarantine_reason = None
        session.flush()
    return _applied(op, existing, existing.revision)


def _apply_archive(session: Session, user: User, op: SyncOperationRequest) -> SyncOperationResult:
    if op.entity is not SyncEntity.vehicle:
        raise _Reject("validation_failed", "Only vehicles can be archived or restored.")
    incoming = None
    if op.payload is not None:
        incoming = _validate_payload(op.entity, op.payload).model_dump(mode="json")
    vehicle = session.get(Vehicle, op.entity_id)
    if vehicle is None:
        raise _Reject("missing_record", "The record no longer exists.")
    _vehicle_for_conflict(session, user, op.entity_id)
    if vehicle.deleted_at is not None:
        raise _ConflictSignal(incoming_payload=incoming)
    archive = op.action is SyncAction.archive
    if (vehicle.archived_at is not None) == archive:
        return _duplicate(op, vehicle)
    if op.base_revision != vehicle.revision:
        raise _ConflictSignal(incoming_payload=incoming)
    vehicle.archived_at = utcnow() if archive else None
    vehicle.updated_at = utcnow()
    vehicle.revision = next_revision(session)
    session.flush()
    return _applied(op, vehicle, vehicle.revision)


def _apply_delete(session: Session, user: User, op: SyncOperationRequest) -> SyncOperationResult:
    if op.entity is SyncEntity.vehicle:
        vehicle = session.get(Vehicle, op.entity_id)
        if vehicle is None or vehicle.deleted_at is not None:
            return _duplicate(op, None)
        vehicle = _vehicle_for_write(session, user, op.entity_id, owner_only=True)
        if vehicle.archived_at is None:
            raise _Reject("not_archived", "Archive the vehicle before deleting it.")
        if op.base_revision != vehicle.revision:
            raise _ConflictSignal(incoming_payload=None)
        vehicle.deleted_at = utcnow()
        vehicle.updated_at = utcnow()
        vehicle.revision = next_revision(session)
        bump_vehicle_access_versions(session, vehicle)
        session.flush()
        return _applied(op, None, vehicle.revision)

    vehicle_id = _vehicle_id_for(session, user, op)
    _vehicle_for_write(session, user, vehicle_id)
    existing = session.get(ENTITY_MODELS[op.entity], op.entity_id)
    if existing is None or existing.deleted_at is not None or existing.vehicle_id != vehicle_id:
        return _duplicate(op, None)
    if op.base_revision != existing.revision:
        raise _ConflictSignal(incoming_payload=None)
    existing.deleted_at = utcnow()
    existing.updated_at = utcnow()
    existing.revision = next_revision(session)
    session.flush()
    return _applied(op, None, existing.revision)


def _apply_fields(obj: object, payload: BaseModel) -> None:
    if isinstance(payload, SyncVehiclePayload):
        for field in (
            "name",
            "make",
            "model",
            "year",
            "license_plate",
            "starting_odometer_km",
            "notes",
        ):
            setattr(obj, field, getattr(payload, field))
    elif isinstance(payload, SyncFillUpPayload):
        for field in (
            "filled_at",
            "odometer_km",
            "volume_l",
            "price_per_liter",
            "is_partial",
            "station",
            "notes",
        ):
            setattr(obj, field, getattr(payload, field))
    elif isinstance(payload, SyncMaintenancePayload):
        obj.service_type = payload.service_type
        obj.performed_at = payload.performed_at
        obj.odometer_km = payload.odometer_km
        obj.cost = payload.cost
        obj.vendor = payload.vendor
        obj.notes = payload.notes
        obj.items = [MaintenanceItem(name=item.name, cost=item.cost) for item in payload.items]
        obj.services = [
            MaintenanceRecordService(service_type=service_type)
            for service_type in payload.service_types
        ]
    elif isinstance(payload, SyncReminderPayload):
        for field in (
            "service_type",
            "interval_days",
            "interval_km",
            "due_on",
            "baseline_at",
            "baseline_odometer_km",
        ):
            setattr(obj, field, getattr(payload, field))


def _assert_reminder_unique(
    session: Session,
    vehicle_id: UUID,
    service_type: str,
    exclude_id: UUID,
) -> None:
    duplicate = session.scalar(
        select(MaintenanceReminder).where(
            MaintenanceReminder.vehicle_id == vehicle_id,
            MaintenanceReminder.service_type == service_type,
            MaintenanceReminder.deleted_at.is_(None),
            MaintenanceReminder.id != exclude_id,
        )
    )
    if duplicate is not None:
        raise _Reject("validation_failed", "A reminder for this service already exists.")


def _apply_operation(session: Session, user: User, op: SyncOperationRequest) -> SyncOperationResult:
    if op.action is SyncAction.create:
        return _apply_create(session, user, op)
    if op.action is SyncAction.update:
        return _apply_update(session, user, op)
    if op.action in (SyncAction.archive, SyncAction.restore):
        return _apply_archive(session, user, op)
    return _apply_delete(session, user, op)


# ---------------------------------------------------------------------------
# Push endpoint
# ---------------------------------------------------------------------------


def _claim_operation(session: Session, user: User, op: SyncOperationRequest) -> SyncOperation:
    """Claim an operation id in the outer transaction, handling retries."""
    existing = session.scalar(
        select(SyncOperation).where(
            SyncOperation.user_id == user.id,
            SyncOperation.operation_id == op.operation_id,
        )
    )
    if existing is not None:
        return existing
    claim = SyncOperation(user_id=user.id, operation_id=op.operation_id)
    session.add(claim)
    try:
        with session.begin_nested():
            session.flush()
    except IntegrityError:
        existing = session.scalar(
            select(SyncOperation).where(
                SyncOperation.user_id == user.id,
                SyncOperation.operation_id == op.operation_id,
            )
        )
        if existing is None:  # pragma: no cover - unique violation implies a row
            raise
        return existing
    return claim


@router.post("/push", response_model=SyncPushResponse)
def push(
    request: Request,
    payload: SyncPushRequest,
    user: UserDependency,
    session: SessionDependency,
) -> SyncPushResponse:
    """Apply a capped batch of outbox operations, one savepoint each."""
    length = request.headers.get("content-length")
    if length is not None:
        try:
            too_large = int(length) > PUSH_MAX_BYTES
        except ValueError:
            too_large = False
        if too_large:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="The push batch is too large.",
            )

    results: list[SyncOperationResult] = []
    for op in payload.operations:
        claim = _claim_operation(session, user, op)
        if claim.result is not None:
            results.append(SyncOperationResult.model_validate(claim.result))
            continue

        try:
            with session.begin_nested():
                outcome = _apply_operation(session, user, op)
                session.flush()
        except _Reject as rejection:
            outcome = _result(
                op,
                SyncResultStatus.rejected,
                code=rejection.code,
                message=rejection.message,
            )
        except _ConflictSignal as signal:
            conflict = _store_conflict(session, user, op, signal)
            outcome = _result(
                op,
                SyncResultStatus.conflict,
                conflict=conflict,
                message="This record changed on another device.",
            )
        except IntegrityError:
            outcome = _result(
                op,
                SyncResultStatus.rejected,
                code="validation_failed",
                message="The record violates a uniqueness or integrity rule.",
            )

        claim.result = outcome.model_dump(mode="json")
        session.flush()
        results.append(outcome)

    session.execute(update(User).where(User.id == user.id).values(last_sync_at=utcnow()))
    session.commit()
    return SyncPushResponse(results=results)


# ---------------------------------------------------------------------------
# Pull endpoint
# ---------------------------------------------------------------------------


def _purge_expired(session: Session, cutoff: datetime) -> None:
    """Drop resolved conflicts and operation receipts past retention."""
    session.execute(
        delete(SyncConflict).where(
            SyncConflict.resolved_at.is_not(None),
            SyncConflict.resolved_at < cutoff,
        )
    )
    session.execute(delete(SyncOperation).where(SyncOperation.created_at < cutoff))


def _pull_changes(
    session: Session,
    scope_ids: set[UUID],
    cursor: int,
    limit: int,
) -> tuple[list[SyncChange], bool]:
    merged: list[SyncChange] = []
    scope_list = list(scope_ids)
    for entity, model in ENTITY_MODELS.items():
        statement = select(model).where(model.revision > cursor)
        if entity is SyncEntity.vehicle:
            statement = statement.where(Vehicle.deleted_at.is_(None), Vehicle.id.in_(scope_list))
        else:
            statement = statement.where(model.vehicle_id.in_(scope_list))
        rows = list(session.scalars(statement.order_by(model.revision).limit(limit + 1)))
        for row in rows:
            deleted = row.deleted_at is not None
            merged.append(
                SyncChange(
                    entity=entity,
                    id=row.id,
                    vehicle_id=row.id if entity is SyncEntity.vehicle else row.vehicle_id,
                    revision=row.revision,
                    deleted=deleted,
                    payload=None if deleted else _entity_payload(entity, row),
                )
            )
    merged.sort(key=lambda change: change.revision)
    has_more = len(merged) > limit
    return merged[:limit], has_more


@router.get("/pull", response_model=SyncPullResponse)
def pull(
    user: UserDependency,
    session: SessionDependency,
    cursor: Annotated[str | None, Query()] = None,
    access_version: Annotated[int | None, Query(ge=0)] = None,
    limit: Annotated[int, Query(ge=1, le=PULL_LIMIT_MAX)] = PULL_LIMIT_DEFAULT,
) -> SyncPullResponse:
    """Return changes after the cursor plus the review queue snapshot.

    A missing cursor and access version is a normal first pull. A mismatched
    access version (or an unparseable cursor) asks the client to prune to the
    returned scope, reset its cursor, and pull again.
    """
    cutoff = _retention_cutoff()
    _purge_expired(session, cutoff)
    # Read the version from the database rather than the dependency object so
    # a membership change committed by another request is always observed.
    access_version_now = session.scalar(select(User.access_version).where(User.id == user.id))
    if access_version_now is None:  # pragma: no cover - authenticated user exists
        access_version_now = 0

    cursor_value = _parse_cursor(cursor)
    reset_required = (cursor is not None and cursor_value is None) or (
        access_version is not None and access_version != access_version_now
    )
    scope_ids = _scope_ids(session, user)
    scope = sorted(scope_ids, key=str)
    session.execute(update(User).where(User.id == user.id).values(last_sync_at=utcnow()))

    if reset_required:
        session.commit()
        return SyncPullResponse(
            changes=[],
            next_cursor=0,
            has_more=False,
            access_version=access_version_now,
            scope=scope,
            reset_required=True,
            conflicts=[],
            resolved_conflicts=[],
            retention_cutoff=cutoff,
        )

    start = cursor_value or 0
    changes, has_more = _pull_changes(session, scope_ids, start, limit)
    next_cursor = changes[-1].revision if changes else start

    conflicts = list(
        session.scalars(
            select(SyncConflict)
            .where(
                SyncConflict.user_id == user.id,
                SyncConflict.status == "open",
                SyncConflict.vehicle_id.in_(scope),
            )
            .order_by(SyncConflict.created_at)
        )
    )
    resolved = list(
        session.scalars(
            select(SyncConflict)
            .where(
                SyncConflict.user_id == user.id,
                SyncConflict.status == "resolved",
                SyncConflict.resolved_at >= cutoff,
                SyncConflict.vehicle_id.in_(scope),
            )
            .order_by(SyncConflict.resolved_at.desc())
        )
    )
    session.commit()
    return SyncPullResponse(
        changes=changes,
        next_cursor=next_cursor,
        has_more=has_more,
        access_version=access_version_now,
        scope=scope,
        reset_required=False,
        conflicts=[_conflict_read(conflict) for conflict in conflicts],
        resolved_conflicts=[
            SyncResolvedSummary(
                id=conflict.id,
                entity=SyncEntity(conflict.entity),
                entity_id=conflict.entity_id,
                action=conflict.action,
                choice=ConflictChoice(conflict.resolution),
                resolved_at=conflict.resolved_at,
            )
            for conflict in resolved
        ],
        retention_cutoff=cutoff,
    )


# ---------------------------------------------------------------------------
# Resolve endpoint
# ---------------------------------------------------------------------------


def _stale_response(conflict: SyncConflict, current: object | None) -> JSONResponse:
    deleted = current is not None and current.deleted_at is not None
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "detail": "The server record changed since this conflict was recorded.",
            "record": None if deleted else _entity_payload(SyncEntity(conflict.entity), current),
            "deleted": deleted,
            "revision": getattr(current, "revision", None),
        },
    )


def _apply_local_resolution(
    session: Session,
    conflict: SyncConflict,
    current: object,
) -> tuple[object | None, bool]:
    """Apply the incoming snapshot; returns the resulting record/deleted flag."""
    entity = SyncEntity(conflict.entity)
    if conflict.incoming_deleted:
        if current.deleted_at is None:
            current.deleted_at = utcnow()
            current.updated_at = utcnow()
            current.revision = next_revision(session)
        if entity is SyncEntity.vehicle:
            bump_vehicle_access_versions(session, current)
        session.flush()
        return None, True

    if conflict.action in ("archive", "restore"):
        if entity is not SyncEntity.vehicle:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Only vehicles can be archived or restored.",
            )
        was_deleted = current.deleted_at is not None
        payload = None
        if conflict.incoming_payload is not None:
            try:
                payload = _validate_payload(entity, conflict.incoming_payload)
            except _Reject as rejection:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=rejection.message,
                ) from rejection
            _apply_fields(current, payload)
        current.archived_at = utcnow() if conflict.action == "archive" else None
        current.deleted_at = None
        current.updated_at = utcnow()
        current.revision = next_revision(session)
        if was_deleted:
            for model in (FillUp, MaintenanceRecord, MaintenanceReminder):
                for child in session.scalars(select(model).where(model.vehicle_id == current.id)):
                    child.revision = next_revision(session)
            bump_vehicle_access_versions(session, current)
        session.flush()
        return current, False

    try:
        payload = _validate_payload(entity, conflict.incoming_payload)
    except _Reject as rejection:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=rejection.message,
        ) from rejection
    _apply_fields(current, payload)
    current.deleted_at = None
    current.updated_at = utcnow()
    current.revision = next_revision(session)

    if entity is SyncEntity.vehicle:
        # A resurrected vehicle and its children look new to every device.
        for model in (FillUp, MaintenanceRecord, MaintenanceReminder):
            for child in session.scalars(select(model).where(model.vehicle_id == current.id)):
                child.revision = next_revision(session)
        bump_vehicle_access_versions(session, current)
    if entity is SyncEntity.reminder:
        session.flush()
        try:
            _assert_reminder_unique(session, current.vehicle_id, current.service_type, current.id)
        except _Reject as rejection:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=rejection.message,
            ) from rejection
    if entity is SyncEntity.fill_up:
        session.flush()
        violation = _sequence_violation(_live_fill_ups(session, current.vehicle_id))
        if violation is not None:
            current.quarantined_at = utcnow()
            current.quarantine_reason = violation
        else:
            current.quarantined_at = None
            current.quarantine_reason = None
    session.flush()
    return current, False


@router.post(
    "/conflicts/{conflict_id}/resolve",
    response_model=ConflictResolution,
    responses={409: {"description": "The server record changed; review the latest version."}},
)
def resolve_conflict(
    conflict_id: UUID,
    payload: ConflictResolveRequest,
    user: UserDependency,
    session: SessionDependency,
) -> ConflictResolution | JSONResponse:
    """Keep the server version or apply the device's stored version."""
    request = payload

    conflict = session.get(SyncConflict, conflict_id)
    if conflict is None or conflict.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conflict not found")

    entity = SyncEntity(conflict.entity)
    current = session.get(ENTITY_MODELS[entity], conflict.entity_id)
    if current is None:
        return _stale_response(conflict, None)

    # Authorize against the record's real vehicle. The stored vehicle id is
    # client-influenced, so a mismatch means this conflict does not describe
    # this record and must never be applied.
    record_vehicle_id = current.id if entity is SyncEntity.vehicle else current.vehicle_id
    if conflict.vehicle_id is not None and conflict.vehicle_id != record_vehicle_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This conflict no longer matches the stored record.",
        )
    _resolve_vehicle_for_write(session, user, record_vehicle_id)

    if conflict.status == "resolved":
        deleted = current.deleted_at is not None
        if conflict.resolution == request.choice.value:
            session.commit()
            return ConflictResolution(
                conflict=_conflict_read(conflict),
                record=None if deleted else _entity_payload(SyncEntity(conflict.entity), current),
                deleted=deleted,
                revision=getattr(current, "revision", None),
            )
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={
                "detail": "This conflict was already resolved the other way.",
                "record": None
                if deleted
                else _entity_payload(SyncEntity(conflict.entity), current),
                "deleted": deleted,
                "revision": getattr(current, "revision", None),
            },
        )

    if current.revision != conflict.server_revision:
        return _stale_response(conflict, current)

    if request.choice is ConflictChoice.server:
        conflict.status = "resolved"
        conflict.resolution = "server"
        conflict.resolved_at = utcnow()
        session.commit()
        deleted = current.deleted_at is not None
        return ConflictResolution(
            conflict=_conflict_read(conflict),
            record=None if deleted else _entity_payload(entity, current),
            deleted=deleted,
            revision=current.revision,
        )

    # Only the owner may keep a local version that resurrects a deleted
    # vehicle; editors must not undo a permanent owner delete.
    if (
        entity is SyncEntity.vehicle
        and not conflict.incoming_deleted
        and current.deleted_at is not None
        and current.owner_id != user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the owner may restore a deleted vehicle.",
        )

    # Local choice: apply the stored incoming snapshot.
    result, deleted = _apply_local_resolution(session, conflict, current)
    conflict.status = "resolved"
    conflict.resolution = "local"
    conflict.resolved_at = utcnow()
    session.commit()
    return ConflictResolution(
        conflict=_conflict_read(conflict),
        record=None if deleted else _entity_payload(entity, result),
        deleted=deleted,
        revision=getattr(result, "revision", None),
    )
