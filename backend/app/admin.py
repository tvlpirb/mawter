"""Administrator endpoints: syncing accounts and attachment quotas (ADR 0025)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.db import get_session
from app.models import Attachment, User, Vehicle
from app.schemas import AdminUserList, AdminUserRead, AdminUserUpdate

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

SessionDependency = Annotated[Session, Depends(get_session)]
SettingsDependency = Annotated[Settings, Depends(get_settings)]
UserDependency = Annotated[User, Depends(get_current_user)]


def require_admin(user: UserDependency, settings: SettingsDependency) -> User:
    """Allow only emails on the configured admin allowlist."""
    if not settings.is_admin_email(user.email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required.",
        )
    return user


AdminDependency = Annotated[User, Depends(require_admin)]


def _vehicle_counts(session: Session) -> dict[UUID, int]:
    rows = session.execute(
        select(Vehicle.owner_id, func.count())
        .where(Vehicle.deleted_at.is_(None), Vehicle.owner_id.is_not(None))
        .group_by(Vehicle.owner_id)
    ).all()
    return {owner_id: count for owner_id, count in rows if owner_id is not None}


def _attachment_totals(session: Session) -> dict[UUID, tuple[int, int]]:
    rows = session.execute(
        select(
            Attachment.owner_id,
            func.count(),
            func.coalesce(func.sum(Attachment.size_bytes), 0),
        )
        .where(Attachment.deleted_at.is_(None))
        .group_by(Attachment.owner_id)
    ).all()
    return {owner_id: (count, int(usage)) for owner_id, count, usage in rows}


def _read_user(
    user: User,
    *,
    settings: Settings,
    vehicles: dict[UUID, int],
    attachments: dict[UUID, tuple[int, int]],
) -> AdminUserRead:
    count, usage = attachments.get(user.id, (0, 0))
    return AdminUserRead(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        created_at=user.created_at,
        last_sync_at=user.last_sync_at,
        access_version=user.access_version,
        vehicle_count=vehicles.get(user.id, 0),
        attachment_count=count,
        attachment_usage_bytes=usage,
        attachment_quota_bytes=user.attachment_quota_bytes,
        is_admin=settings.is_admin_email(user.email),
    )


@router.get("/users", response_model=AdminUserList)
def list_users(
    admin: AdminDependency,
    session: SessionDependency,
    settings: SettingsDependency,
) -> AdminUserList:
    """List accounts with their sync activity, storage usage, and quota."""
    del admin  # authentication and authorization only
    users = list(session.scalars(select(User).order_by(User.created_at, User.email)))
    vehicles = _vehicle_counts(session)
    attachments = _attachment_totals(session)
    return AdminUserList(
        items=[
            _read_user(
                user,
                settings=settings,
                vehicles=vehicles,
                attachments=attachments,
            )
            for user in users
        ]
    )


@router.patch("/users/{user_id}", response_model=AdminUserRead)
def update_user_quota(
    user_id: UUID,
    payload: AdminUserUpdate,
    admin: AdminDependency,
    session: SessionDependency,
    settings: SettingsDependency,
) -> AdminUserRead:
    """Change one account's attachment quota."""
    del admin
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found")
    user.attachment_quota_bytes = payload.attachment_quota_bytes
    session.commit()
    session.refresh(user)
    vehicles = _vehicle_counts(session)
    attachments = _attachment_totals(session)
    return _read_user(
        user,
        settings=settings,
        vehicles=vehicles,
        attachments=attachments,
    )
