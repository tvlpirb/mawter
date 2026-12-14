"""Clerk webhook verification and account lifecycle tests (ADR 0028)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from collections.abc import Callable
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.auth import get_current_claims, get_current_user
from app.config import get_settings
from app.models import DeletedAccount, User, Vehicle

WEBHOOK_SECRET = "whsec_" + base64.b64encode(b"odojournal-test-webhook-key").decode()


def _headers(
    body: bytes,
    *,
    secret: str = WEBHOOK_SECRET,
    timestamp: int | None = None,
    message_id: str = "msg_test",
) -> dict[str, str]:
    sent_at = int(time.time()) if timestamp is None else timestamp
    key = base64.b64decode(secret.removeprefix("whsec_"))
    signed = f"{message_id}.{sent_at}.".encode() + body
    signature = base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode()
    return {
        "content-type": "application/json",
        "svix-id": message_id,
        "svix-timestamp": str(sent_at),
        "svix-signature": f"v1,{signature}",
    }


def _post(
    client: TestClient,
    payload: dict[str, Any],
    *,
    secret: str = WEBHOOK_SECRET,
    timestamp: int | None = None,
) -> Any:
    body = json.dumps(payload).encode()
    return client.post(
        "/webhooks/clerk",
        content=body,
        headers=_headers(body, secret=secret, timestamp=timestamp),
    )


def _configure_webhook(app: FastAPI) -> None:
    app.state.settings.clerk_webhook_secret = WEBHOOK_SECRET


def _updated_event(
    subject: str,
    *,
    email: str | None = None,
    verified: bool = True,
    first_name: str | None = "New",
    last_name: str | None = "Name",
    username: str | None = None,
) -> dict[str, Any]:
    addresses = []
    if email is not None:
        addresses.append(
            {
                "id": "email_1",
                "email_address": email,
                "verification": {"status": "verified" if verified else "unverified"},
            }
        )
    return {
        "type": "user.updated",
        "data": {
            "id": subject,
            "first_name": first_name,
            "last_name": last_name,
            "username": username,
            "primary_email_address_id": "email_1" if addresses else None,
            "email_addresses": addresses,
        },
    }


def _deleted_event(subject: str) -> dict[str, Any]:
    return {"type": "user.deleted", "data": {"id": subject, "deleted": True}}


def test_webhook_requires_a_configured_secret(app: FastAPI, client: TestClient) -> None:
    app.state.settings.clerk_webhook_secret = ""

    response = _post(client, _deleted_event("someone"))

    assert response.status_code == 503


def test_invalid_and_stale_signatures_are_rejected(app: FastAPI, client: TestClient) -> None:
    _configure_webhook(app)
    body = json.dumps(_deleted_event("someone")).encode()

    wrong_secret = "whsec_" + base64.b64encode(b"wrong-key").decode()
    invalid = client.post(
        "/webhooks/clerk",
        content=body,
        headers=_headers(body, secret=wrong_secret),
    )
    stale = client.post(
        "/webhooks/clerk",
        content=body,
        headers=_headers(body, timestamp=int(time.time()) - 3600),
    )

    assert invalid.status_code == 401
    assert stale.status_code == 401


def test_malformed_events_are_rejected(app: FastAPI, client: TestClient) -> None:
    _configure_webhook(app)

    body = b"not json"
    malformed = client.post("/webhooks/clerk", content=body, headers=_headers(body))

    body = json.dumps({"type": "user.updated"}).encode()
    missing_data = client.post("/webhooks/clerk", content=body, headers=_headers(body))

    assert malformed.status_code == 400
    assert missing_data.status_code == 400


def test_unknown_event_and_unknown_subject_are_acknowledged(
    app: FastAPI, client: TestClient
) -> None:
    _configure_webhook(app)

    unknown_event = _post(client, {"type": "organization.created", "data": {}})
    unknown_update = _post(client, _updated_event("never-signed-in"))

    assert unknown_event.status_code == 200
    assert unknown_update.status_code == 200
    with app.state.session_factory() as session:
        assert (
            session.scalar(select(User).where(User.provider_subject == "never-signed-in")) is None
        )


def test_user_updated_syncs_verified_email_and_display_name(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
) -> None:
    _configure_webhook(app)
    user = make_user(
        subject="user-update",
        email="user-update@users.invalid",
        display_name="Old Name",
    )

    response = _post(
        client,
        _updated_event(
            user.provider_subject,
            email="new@example.com",
        ),
    )

    assert response.status_code == 200, response.text
    with app.state.session_factory() as session:
        fresh = session.get(User, user.id)
        assert fresh is not None
        assert fresh.email == "new@example.com"
        assert fresh.display_name == "New Name"


def test_unverified_email_and_email_collisions_keep_the_stored_address(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
) -> None:
    _configure_webhook(app)
    first = make_user(subject="first-email", email="first@example.com")
    second = make_user(subject="second-email", email="second@example.com")

    unverified = _post(
        client,
        _updated_event(first.provider_subject, email="unverified@example.com", verified=False),
    )
    collision = _post(
        client,
        _updated_event(second.provider_subject, email="first@example.com"),
    )

    assert unverified.status_code == 200
    assert collision.status_code == 200
    with app.state.session_factory() as session:
        first_fresh = session.get(User, first.id)
        second_fresh = session.get(User, second.id)
        assert first_fresh is not None and first_fresh.email == "first@example.com"
        assert second_fresh is not None and second_fresh.email == "second@example.com"


def test_user_deleted_removes_the_account_and_data(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    _configure_webhook(app)
    user = make_user(subject="user-delete", email="delete@example.com")
    act_as(user)
    vehicle = client.post(
        "/api/v1/vehicles",
        json={"name": "Delete me", "make": "Honda", "model": "Civic", "year": 2020},
    )
    assert vehicle.status_code == 201

    response = _post(client, _deleted_event(user.provider_subject))

    assert response.status_code == 200
    with app.state.session_factory() as session:
        assert session.get(User, user.id) is None
        assert session.scalar(select(Vehicle).where(Vehicle.owner_id == user.id)) is None
        assert session.get(DeletedAccount, user.provider_subject) is not None

    repeated = _post(client, _deleted_event(user.provider_subject))
    assert repeated.status_code == 200


def test_deleted_subject_cannot_be_reprovisioned(app: FastAPI, client: TestClient) -> None:
    _configure_webhook(app)
    _post(client, _deleted_event("deleted-token"))

    app.dependency_overrides[get_settings] = lambda: app.state.settings
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides[get_current_claims] = lambda: {
        "sub": "deleted-token",
        "email": "deleted@example.com",
    }

    response = client.get("/api/v1/me")

    assert response.status_code == 401
    with app.state.session_factory() as session:
        assert session.scalar(select(User).where(User.provider_subject == "deleted-token")) is None


def test_user_deleted_bumps_member_access_versions(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    from uuid import UUID

    from app.models import VehicleMember

    _configure_webhook(app)
    owner = make_user(subject="webhook-owner", email="webhook-owner@example.com")
    member = make_user(subject="webhook-member", email="webhook-member@example.com")
    act_as(owner)
    vehicle = client.post(
        "/api/v1/vehicles",
        json={"name": "Shared", "make": "Toyota", "model": "Corolla", "year": 2020},
    ).json()
    with app.state.session_factory() as session:
        session.add(
            VehicleMember(
                vehicle_id=UUID(vehicle["id"]),
                user_id=member.id,
                role="editor",
            )
        )
        session.commit()
        before = session.get(User, member.id).access_version

    assert _post(client, _deleted_event(owner.provider_subject)).status_code == 200

    with app.state.session_factory() as session:
        assert session.get(User, member.id).access_version == before + 1
