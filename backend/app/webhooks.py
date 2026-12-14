"""Verified Clerk webhooks for profile changes and account deletion (ADR 0028)."""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import logging
import time
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.access import bump_vehicle_access_versions
from app.config import Settings, get_settings
from app.db import get_session
from app.models import Attachment, DeletedAccount, User, Vehicle
from app.schemas import WebhookAck

logger = logging.getLogger(__name__)

router = APIRouter(tags=["webhooks"])

WEBHOOK_TOLERANCE_SECONDS = 5 * 60

SettingsDependency = Annotated[Settings, Depends(get_settings)]
SessionDependency = Annotated[Session, Depends(get_session)]


class ClerkWebhookEvent(BaseModel):
    """The subset of a Clerk webhook delivery that OdoJournal handles."""

    model_config = ConfigDict(extra="ignore")

    type: str
    data: dict[str, Any]


async def _raw_body(request: Request) -> bytes:
    """Read the exact bytes Clerk signed; JSON parsing must happen after."""
    return await request.body()


def _decode_webhook_secret(secret: str) -> bytes:
    value = secret.strip()
    if value.startswith("whsec_"):
        value = value.removeprefix("whsec_")
    try:
        return base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError) as error:
        logger.error("CLERK_WEBHOOK_SECRET is not valid base64")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Webhook verification is not configured correctly.",
        ) from error


def _verify_signature(
    *,
    secret: str,
    svix_id: str | None,
    svix_timestamp: str | None,
    svix_signature: str | None,
    body: bytes,
) -> None:
    """Reject unsigned, tampered, or replayed Clerk deliveries."""
    if not svix_id or not svix_timestamp or not svix_signature:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing webhook signature headers.",
        )
    try:
        timestamp = int(svix_timestamp)
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook timestamp.",
        ) from error
    if abs(int(time.time()) - timestamp) > WEBHOOK_TOLERANCE_SECONDS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Webhook timestamp is outside the allowed window.",
        )

    signed = f"{svix_id}.{svix_timestamp}.".encode() + body
    expected = base64.b64encode(
        hmac.new(_decode_webhook_secret(secret), signed, hashlib.sha256).digest()
    ).decode()
    provided = [
        part.removeprefix("v1,") for part in svix_signature.split() if part.startswith("v1,")
    ]
    if not any(hmac.compare_digest(expected, candidate) for candidate in provided):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook signature.",
        )


def _verified_email(data: dict[str, Any]) -> str | None:
    """Return the primary verified address, else any verified address."""
    addresses = data.get("email_addresses")
    if not isinstance(addresses, list):
        return None
    primary_id = data.get("primary_email_address_id")
    candidates: list[tuple[bool, str]] = []
    for address in addresses:
        if not isinstance(address, dict):
            continue
        email = address.get("email_address")
        verification = address.get("verification")
        verified = isinstance(verification, dict) and verification.get("status") == "verified"
        if not verified or not isinstance(email, str) or not email.strip():
            continue
        candidates.append((address.get("id") == primary_id, email.strip()))
    for is_primary, email in candidates:
        if is_primary:
            return email
    return candidates[0][1] if candidates else None


def _display_name(data: dict[str, Any]) -> str | None:
    parts = [
        str(value).strip()
        for value in (data.get("first_name"), data.get("last_name"))
        if isinstance(value, str) and value.strip()
    ]
    if parts:
        return " ".join(parts)
    username = data.get("username")
    if isinstance(username, str) and username.strip():
        return username.strip()
    return None


def _apply_profile_update(session: Session, data: dict[str, Any], subject: str) -> None:
    user = session.scalar(select(User).where(User.provider_subject == subject))
    if user is None:
        return
    email = _verified_email(data)
    if email is not None and email != user.email:
        collision = session.scalar(select(User.id).where(User.email == email, User.id != user.id))
        if collision is None:
            user.email = email
        else:
            logger.warning(
                "Clerk email update for %s collides with another account; keeping %s",
                subject,
                user.email,
            )
    user.display_name = _display_name(data)
    session.commit()


def _apply_deletion(session: Session, subject: str, settings: Settings) -> None:
    if session.get(DeletedAccount, subject) is None:
        session.add(DeletedAccount(provider_subject=subject))
    user = session.scalar(select(User).where(User.provider_subject == subject))
    hashes: set[str] = set()
    if user is not None:
        # Members lose these vehicles when the owner's account is deleted.
        owned_vehicles = list(session.scalars(select(Vehicle).where(Vehicle.owner_id == user.id)))
        hashes = set(
            session.scalars(
                select(Attachment.sha256).where(
                    or_(
                        Attachment.owner_id == user.id,
                        Attachment.vehicle_id.in_(
                            select(Vehicle.id).where(Vehicle.owner_id == user.id)
                        ),
                    )
                )
            )
        )
        for vehicle in owned_vehicles:
            bump_vehicle_access_versions(session, vehicle)
        session.delete(user)
    session.commit()
    for sha256 in hashes:
        live = session.scalar(
            select(func.count())
            .select_from(Attachment)
            .where(
                Attachment.sha256 == sha256,
                Attachment.deleted_at.is_(None),
            )
        )
        if not live:
            Path(settings.attachment_storage_dir, sha256).unlink(missing_ok=True)


@router.post("/webhooks/clerk", response_model=WebhookAck)
def clerk_webhook(
    body: Annotated[bytes, Depends(_raw_body)],
    session: SessionDependency,
    settings: SettingsDependency,
    svix_id: Annotated[str | None, Header(alias="svix-id")] = None,
    svix_timestamp: Annotated[str | None, Header(alias="svix-timestamp")] = None,
    svix_signature: Annotated[str | None, Header(alias="svix-signature")] = None,
) -> WebhookAck:
    """Apply a verified Clerk user update or deletion."""
    if not settings.clerk_webhook_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Webhooks are not configured.",
        )
    _verify_signature(
        secret=settings.clerk_webhook_secret,
        svix_id=svix_id,
        svix_timestamp=svix_timestamp,
        svix_signature=svix_signature,
        body=body,
    )

    try:
        payload = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Webhook body is not valid JSON.",
        ) from error
    try:
        event = ClerkWebhookEvent.model_validate(payload)
    except ValidationError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Webhook body is not a valid event.",
        ) from error

    if event.type not in {"user.updated", "user.deleted"}:
        return WebhookAck()

    subject = event.data.get("id")
    if not isinstance(subject, str) or not subject.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Webhook data has no user id.",
        )
    subject = subject.strip()

    if event.type == "user.updated":
        _apply_profile_update(session, event.data, subject)
    else:
        _apply_deletion(session, subject, settings)
    return WebhookAck()
