"""Registration policy and invite provisioning (ADR 0026)."""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.auth import get_current_claims, get_current_user
from app.config import get_settings
from app.models import InviteCode, RegistrationSettings, User, Vehicle
from app.registration import generate_invite_code


def _client(app: FastAPI) -> TestClient:
    app.dependency_overrides[get_settings] = lambda: app.state.settings
    return TestClient(app)


def _sign_in_as_claims(app: FastAPI, subject: str, email: str) -> None:
    """Exercise the real provisioning dependency for a verified token."""
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides[get_current_claims] = lambda: {
        "sub": subject,
        "email": email,
        "name": "New account",
    }


def _close_registration(app: FastAPI) -> None:
    with app.state.session_factory() as session:
        session.add(RegistrationSettings(id=1, registration_enabled=False))
        session.commit()


def _configure_admin(app: FastAPI, email: str = "admin@example.com") -> None:
    app.state.settings.admin_emails = [email]


def _admin_client(
    app: FastAPI,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> tuple[TestClient, User]:
    _configure_admin(app)
    admin = make_user(subject="admin-subject", email="admin@example.com")
    act_as(admin)
    return _client(app), admin


def _create_invite(client: TestClient) -> dict[str, Any]:
    response = client.post("/api/v1/admin/invites")
    assert response.status_code == 201, response.text
    return response.json()


def test_open_registration_provisions_on_first_sign_in(app: FastAPI) -> None:
    _sign_in_as_claims(app, "new-open", "new-open@example.com")
    client = _client(app)

    response = client.get("/api/v1/me")

    assert response.status_code == 200, response.text
    assert response.json()["email"] == "new-open@example.com"
    with app.state.session_factory() as session:
        user = session.scalar(select(User).where(User.provider_subject == "new-open"))
        assert user is not None


def test_closed_registration_blocks_a_new_account(app: FastAPI) -> None:
    _close_registration(app)
    _sign_in_as_claims(app, "new-closed", "new-closed@example.com")
    client = _client(app)

    response = client.get("/api/v1/me")

    assert response.status_code == 403
    assert "invite code is required" in response.json()["detail"]
    with app.state.session_factory() as session:
        assert session.scalar(select(User).where(User.provider_subject == "new-closed")) is None


def test_invite_provisions_once_and_marks_the_code_used(
    app: FastAPI,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    client, _admin = _admin_client(app, make_user, act_as)
    assert (
        client.patch(
            "/api/v1/admin/registration",
            json={"registration_enabled": False},
        ).status_code
        == 200
    )
    invite = _create_invite(client)
    assert re.fullmatch(r"[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){3}", invite["code"])
    assert invite["status"] == "active"

    _sign_in_as_claims(app, "invited", "invited@example.com")
    # Input normalization: lowercase, no dashes.
    messy_code = invite["code"].replace("-", "").lower()
    response = client.get("/api/v1/me", headers={"X-OdoJournal-Invite-Code": messy_code})

    assert response.status_code == 200, response.text
    invited = response.json()
    with app.state.session_factory() as session:
        stored = session.get(InviteCode, UUID(invite["id"]))
        assert stored is not None
        assert stored.used_at is not None
        assert str(stored.used_by_id) == invited["id"]

    _sign_in_as_claims(app, "second", "second@example.com")
    replay = client.get(
        "/api/v1/me",
        headers={"X-OdoJournal-Invite-Code": invite["code"]},
    )
    assert replay.status_code == 403
    with app.state.session_factory() as session:
        assert session.scalar(select(User).where(User.provider_subject == "second")) is None


def test_legacy_invite_header_still_provisions_an_account(
    app: FastAPI,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    client, _admin = _admin_client(app, make_user, act_as)
    client.patch("/api/v1/admin/registration", json={"registration_enabled": False})
    invite = _create_invite(client)

    _sign_in_as_claims(app, "legacy-header", "legacy-header@example.com")
    response = client.get(
        "/api/v1/me",
        headers={"X-Mawter-Invite-Code": invite["code"]},
    )

    assert response.status_code == 200, response.text
    assert response.json()["email"] == "legacy-header@example.com"


def test_invalid_and_revoked_codes_are_rejected(
    app: FastAPI,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    client, admin = _admin_client(app, make_user, act_as)
    client.patch("/api/v1/admin/registration", json={"registration_enabled": False})
    invite = _create_invite(client)

    _sign_in_as_claims(app, "bogus", "bogus@example.com")
    bad = client.get("/api/v1/me", headers={"X-OdoJournal-Invite-Code": "NOT-A-REAL-CODE"})
    assert bad.status_code == 403

    act_as(admin)
    revoked = client.delete(f"/api/v1/admin/invites/{invite['id']}")
    assert revoked.status_code == 204

    _sign_in_as_claims(app, "revoked-user", "revoked@example.com")
    response = client.get("/api/v1/me", headers={"X-OdoJournal-Invite-Code": invite["code"]})
    assert response.status_code == 403
    with app.state.session_factory() as session:
        assert session.scalar(select(User).where(User.provider_subject == "revoked-user")) is None


def test_existing_accounts_ignore_closed_registration(app: FastAPI) -> None:
    with app.state.session_factory() as session:
        session.add(
            User(
                provider_subject="existing",
                email="existing@example.com",
                display_name="Existing",
            )
        )
        session.add(RegistrationSettings(id=1, registration_enabled=False))
        session.commit()

    _sign_in_as_claims(app, "existing", "existing@example.com")
    response = _client(app).get("/api/v1/me")

    assert response.status_code == 200
    assert response.json()["email"] == "existing@example.com"


def test_registration_admin_endpoints_require_an_admin(
    client: TestClient,
) -> None:
    assert client.get("/api/v1/admin/registration").status_code == 403
    assert (
        client.patch(
            "/api/v1/admin/registration",
            json={"registration_enabled": False},
        ).status_code
        == 403
    )
    assert client.post("/api/v1/admin/invites").status_code == 403
    assert (
        client.delete("/api/v1/admin/invites/00000000-0000-0000-0000-000000000000").status_code
        == 403
    )


def test_registration_state_and_invite_lifecycle(
    app: FastAPI,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    client, admin = _admin_client(app, make_user, act_as)

    initial = client.get("/api/v1/admin/registration")
    assert initial.status_code == 200
    assert initial.json() == {"registration_enabled": True, "invites": []}

    disabled = client.patch(
        "/api/v1/admin/registration",
        json={"registration_enabled": False},
    )
    assert disabled.status_code == 200
    assert disabled.json() == {"registration_enabled": False}

    invite = _create_invite(client)
    _sign_in_as_claims(app, "lifecycle", "lifecycle@example.com")
    assert (
        client.get("/api/v1/me", headers={"X-OdoJournal-Invite-Code": invite["code"]}).status_code
        == 200
    )

    act_as(admin)
    listed = client.get("/api/v1/admin/registration").json()
    assert listed["registration_enabled"] is False
    used = next(item for item in listed["invites"] if item["id"] == invite["id"])
    assert used["status"] == "used"
    assert used["used_by_email"] == "lifecycle@example.com"
    assert used["created_by_email"] == "admin@example.com"

    assert client.delete(f"/api/v1/admin/invites/{invite['id']}").status_code == 409

    second = _create_invite(client)
    assert client.delete(f"/api/v1/admin/invites/{second['id']}").status_code == 204
    assert client.delete(f"/api/v1/admin/invites/{second['id']}").status_code == 204
    listed_again = client.get("/api/v1/admin/registration").json()
    revoked = next(item for item in listed_again["invites"] if item["id"] == second["id"])
    assert revoked["status"] == "revoked"

    missing = client.delete("/api/v1/admin/invites/00000000-0000-0000-0000-000000000000")
    assert missing.status_code == 404


def test_first_account_with_an_invite_claims_legacy_vehicles(app: FastAPI) -> None:
    with app.state.session_factory() as session:
        session.add(
            Vehicle(
                name="Legacy",
                make="Honda",
                model="Civic",
                year=2019,
                owner_id=None,
            )
        )
        session.add(RegistrationSettings(id=1, registration_enabled=False))
        code = generate_invite_code(session)
        session.add(InviteCode(code=code))
        session.commit()

    _sign_in_as_claims(app, "first-invited", "first-invited@example.com")
    client = _client(app)
    response = client.get(
        "/api/v1/vehicles?status=all",
        headers={"X-OdoJournal-Invite-Code": code},
    )

    assert response.status_code == 200, response.text
    assert any(item["name"] == "Legacy" for item in response.json()["items"])
