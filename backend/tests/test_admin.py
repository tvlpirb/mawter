"""Admin user list, attachment quotas, and /me admin fields (ADR 0025)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.auth import get_current_claims, get_current_user
from app.config import get_settings
from app.models import Attachment, User, Vehicle, utcnow
from app.revisions import next_revision

DEFAULT_QUOTA = 50 * 1024 * 1024


def _configure_admin(app: FastAPI, email: str = "admin@example.com") -> None:
    app.state.settings.admin_emails = [email]


def _create_user(
    make_user: Callable[..., User], act_as: Callable[[User], None], email: str
) -> User:
    user = make_user(subject=email, email=email)
    act_as(user)
    return user


def _create_vehicle(client: TestClient, name: str = "Admin test car") -> dict[str, Any]:
    response = client.post(
        "/api/v1/vehicles",
        json={"name": name, "make": "Honda", "model": "Civic", "year": 2021},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _user_entry(users: list[dict[str, Any]], email: str) -> dict[str, Any]:
    return next(user for user in users if user["email"] == email)


def test_me_reports_admin_and_quota(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    _configure_admin(app)
    admin = _create_user(make_user, act_as, "admin@example.com")

    response = client.get("/api/v1/me")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == str(admin.id)
    assert body["is_admin"] is True
    assert body["attachment_quota_bytes"] == DEFAULT_QUOTA
    assert body["last_sync_at"] is None

    other = _create_user(make_user, act_as, "other@example.com")
    response = client.get("/api/v1/me")
    assert response.status_code == 200
    assert response.json()["is_admin"] is False
    assert response.json()["email"] == other.email


def test_admin_user_id_allowlist_works_without_an_email_claim(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    app.state.settings.admin_user_ids = ["user_admin"]
    admin = make_user(
        subject="user_admin",
        email="user_admin@users.invalid",
    )
    act_as(admin)

    me = client.get("/api/v1/me")
    assert me.status_code == 200
    assert me.json()["is_admin"] is True
    assert client.get("/api/v1/admin/users").status_code == 200
    assert client.get("/api/v1/admin/registration").status_code == 200


def test_verified_email_claim_replaces_a_placeholder_and_grants_admin(
    app: FastAPI,
) -> None:
    app.state.settings.admin_emails = ["talhah@example.com"]
    with app.state.session_factory() as session:
        session.add(
            User(
                provider_subject="user_real",
                email="user_real@users.invalid",
                display_name=None,
            )
        )
        session.commit()

    app.dependency_overrides[get_settings] = lambda: app.state.settings
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides[get_current_claims] = lambda: {
        "sub": "user_real",
        "email": "talhah@example.com",
    }

    response = TestClient(app).get("/api/v1/me")

    assert response.status_code == 200, response.text
    assert response.json()["is_admin"] is True
    with app.state.session_factory() as session:
        user = session.scalar(select(User).where(User.provider_subject == "user_real"))
        assert user is not None
        assert user.email == "talhah@example.com"


def test_stale_token_email_does_not_overwrite_a_real_address(
    app: FastAPI,
) -> None:
    with app.state.session_factory() as session:
        session.add(
            User(
                provider_subject="user_managed",
                email="current@example.com",
                display_name=None,
            )
        )
        session.commit()

    app.dependency_overrides[get_settings] = lambda: app.state.settings
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides[get_current_claims] = lambda: {
        "sub": "user_managed",
        "email": "stale@example.com",
    }

    response = TestClient(app).get("/api/v1/me")

    assert response.status_code == 200
    with app.state.session_factory() as session:
        user = session.scalar(select(User).where(User.provider_subject == "user_managed"))
        assert user is not None
        assert user.email == "current@example.com"


def test_admin_endpoints_reject_non_admins(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    _configure_admin(app)
    user = _create_user(make_user, act_as, "other@example.com")

    assert client.get("/api/v1/admin/users").status_code == 403
    response = client.patch(
        f"/api/v1/admin/users/{user.id}",
        json={"attachment_quota_bytes": 1024},
    )
    assert response.status_code == 403


def test_admin_lists_accounts_with_usage_and_quota(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    _configure_admin(app)
    admin = _create_user(make_user, act_as, "admin@example.com")
    act_as(admin)
    _create_vehicle(client)

    member = _create_user(make_user, act_as, "member@example.com")
    act_as(member)
    member_vehicle = _create_vehicle(client, name="Member car")

    with app.state.session_factory() as session:
        member_row = session.get(User, member.id)
        session.add(
            Attachment(
                owner_id=member.id,
                vehicle_id=UUID(member_vehicle["id"]),
                entity_type="vehicle",
                entity_id=UUID(member_vehicle["id"]),
                kind="document",
                filename="registration.pdf",
                mime_type="application/pdf",
                size_bytes=1234,
                sha256="a" * 64,
                revision=next_revision(session),
            )
        )
        # Tombstoned attachments do not count toward usage.
        session.add(
            Attachment(
                owner_id=member.id,
                vehicle_id=UUID(member_vehicle["id"]),
                entity_type="vehicle",
                entity_id=UUID(member_vehicle["id"]),
                kind="document",
                filename="old.pdf",
                mime_type="application/pdf",
                size_bytes=9999,
                sha256="b" * 64,
                revision=next_revision(session),
                deleted_at=utcnow(),
            )
        )
        session.commit()
        assert member_row is not None

    act_as(admin)
    response = client.get("/api/v1/admin/users")
    assert response.status_code == 200, response.text
    users = response.json()["items"]
    admin_entry = _user_entry(users, "admin@example.com")
    member_entry = _user_entry(users, "member@example.com")

    assert admin_entry["is_admin"] is True
    assert admin_entry["vehicle_count"] == 1
    assert admin_entry["attachment_count"] == 0
    assert admin_entry["attachment_usage_bytes"] == 0
    assert admin_entry["attachment_quota_bytes"] == DEFAULT_QUOTA

    assert member_entry["is_admin"] is False
    assert member_entry["vehicle_count"] == 1
    assert member_entry["attachment_count"] == 1
    assert member_entry["attachment_usage_bytes"] == 1234
    assert member_entry["attachment_quota_bytes"] == DEFAULT_QUOTA
    assert member_entry["last_sync_at"] is None


def test_admin_updates_a_quota(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    _configure_admin(app)
    admin = _create_user(make_user, act_as, "admin@example.com")
    member = _create_user(make_user, act_as, "member@example.com")
    act_as(admin)

    response = client.patch(
        f"/api/v1/admin/users/{member.id}",
        json={"attachment_quota_bytes": 5 * 1024 * 1024},
    )
    assert response.status_code == 200, response.text
    assert response.json()["attachment_quota_bytes"] == 5 * 1024 * 1024

    listed = _user_entry(client.get("/api/v1/admin/users").json()["items"], member.email)
    assert listed["attachment_quota_bytes"] == 5 * 1024 * 1024

    negative = client.patch(
        f"/api/v1/admin/users/{member.id}",
        json={"attachment_quota_bytes": -1},
    )
    assert negative.status_code == 422

    missing = client.patch(
        "/api/v1/admin/users/00000000-0000-0000-0000-000000000000",
        json={"attachment_quota_bytes": 1024},
    )
    assert missing.status_code == 404


def test_pull_and_push_record_last_sync(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    _configure_admin(app)
    admin = _create_user(make_user, act_as, "admin@example.com")
    act_as(admin)

    assert client.get("/api/v1/sync/pull").status_code == 200
    listed = _user_entry(client.get("/api/v1/admin/users").json()["items"], admin.email)
    assert listed["last_sync_at"] is not None

    pushed = client.post("/api/v1/sync/push", json={"operations": []})
    assert pushed.status_code == 200
    with app.state.session_factory() as session:
        fresh = session.scalar(select(User).where(User.id == admin.id))
        assert fresh is not None
        assert fresh.last_sync_at is not None
        assert session.scalar(select(Vehicle).where(Vehicle.owner_id == admin.id)) is None
