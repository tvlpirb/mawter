"""Authentication and per-user isolation tests (ADR 0012)."""

from __future__ import annotations

from collections.abc import Callable
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import get_current_claims, get_current_user
from app.config import get_settings
from app.models import User


def _vehicle(name: str = "Daily") -> dict[str, object]:
    return {"name": name, "make": "Toyota", "model": "Corolla", "year": 2020}


def test_missing_token_is_rejected(app: FastAPI, client: TestClient) -> None:
    app.dependency_overrides.pop(get_current_user)
    response = client.get("/api/v1/vehicles")
    assert response.status_code == 401


def test_health_stays_public(app: FastAPI, client: TestClient) -> None:
    app.dependency_overrides.pop(get_current_user)
    response = client.get("/health")
    assert response.status_code == 200


def test_invalid_token_is_rejected(
    app: FastAPI, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    app.state.settings.clerk_issuer = "https://example.clerk.accounts.dev"
    app.dependency_overrides.pop(get_current_user)

    class BrokenJwks:
        def get_signing_key_from_jwt(self, _token: str):
            raise ValueError("unknown key")

    monkeypatch.setattr("app.auth._jwks_client", lambda _url: BrokenJwks(), raising=True)

    response = client.get("/api/v1/vehicles", headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 401


def test_me_returns_the_current_user(
    client: TestClient, make_user: Callable[..., User], act_as: Callable[[User], None]
) -> None:
    user = make_user(subject="me-user", email="me@example.com", display_name="Me")
    act_as(user)

    response = client.get("/api/v1/me")

    assert response.status_code == 200
    assert response.json()["email"] == "me@example.com"
    assert response.json()["display_name"] == "Me"


def test_users_cannot_see_each_others_vehicles(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    alice = make_user(subject="alice", email="alice@example.com")
    bob = make_user(subject="bob", email="bob@example.com")

    act_as(alice)
    created = client.post("/api/v1/vehicles", json=_vehicle("Alice car")).json()

    # Bob sees an empty list and cannot fetch or change Alice's vehicle.
    act_as(bob)
    listing = client.get("/api/v1/vehicles?status=all").json()
    assert listing["items"] == []
    assert client.get(f"/api/v1/vehicles/{created['id']}").status_code == 404
    assert (
        client.patch(f"/api/v1/vehicles/{created['id']}", json={"name": "Hijacked"}).status_code
        == 404
    )


def test_fill_ups_are_scoped_to_the_vehicle_owner(
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    alice = make_user(subject="alice-f", email="alice-f@example.com")
    bob = make_user(subject="bob-f", email="bob-f@example.com")

    act_as(alice)
    vehicle = client.post("/api/v1/vehicles", json=_vehicle()).json()
    assert (
        client.post(
            f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
            json={
                "filled_at": "2026-11-01T10:00:00",
                "odometer_km": 1000,
                "volume_l": 40,
                "price_per_liter": 1.5,
            },
        ).status_code
        == 201
    )

    act_as(bob)
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}/fill-ups").status_code == 404
    assert (
        client.post(
            f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
            json={
                "filled_at": "2026-11-02T10:00:00",
                "odometer_km": 1100,
                "volume_l": 40,
                "price_per_liter": 1.5,
            },
        ).status_code
        == 404
    )


def test_editor_can_write_but_not_delete(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    from app.models import VehicleMember

    owner = make_user(subject="owner", email="owner@example.com")
    editor = make_user(subject="editor", email="editor@example.com")

    act_as(owner)
    vehicle = client.post("/api/v1/vehicles", json=_vehicle()).json()
    with app.state.session_factory() as session:
        session.add(VehicleMember(vehicle_id=UUID(vehicle["id"]), user_id=editor.id, role="editor"))
        session.commit()

    act_as(editor)
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}").status_code == 200
    assert (
        client.patch(f"/api/v1/vehicles/{vehicle['id']}", json={"name": "Editor name"}).status_code
        == 200
    )
    # Archive is a write; permanent deletion is owner-only.
    assert client.post(f"/api/v1/vehicles/{vehicle['id']}/archive").status_code == 200
    assert client.delete(f"/api/v1/vehicles/{vehicle['id']}").status_code == 403


def test_viewer_is_read_only(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    from app.models import VehicleMember

    owner = make_user(subject="owner-v", email="owner-v@example.com")
    viewer = make_user(subject="viewer", email="viewer@example.com")

    act_as(owner)
    vehicle = client.post("/api/v1/vehicles", json=_vehicle()).json()
    with app.state.session_factory() as session:
        session.add(VehicleMember(vehicle_id=UUID(vehicle["id"]), user_id=viewer.id, role="viewer"))
        session.commit()

    act_as(viewer)
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}").status_code == 200
    assert (
        client.patch(f"/api/v1/vehicles/{vehicle['id']}", json={"name": "Nope"}).status_code == 403
    )


def test_first_user_claims_legacy_rows(app: FastAPI) -> None:
    """Vehicles that predate ownership are adopted by the first account."""
    from app.models import Vehicle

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
        session.commit()

    # No account exists yet; the real provisioning path runs for the first
    # sign-in and should claim the unowned row.
    app.dependency_overrides[get_settings] = lambda: app.state.settings
    app.dependency_overrides[get_current_claims] = lambda: {
        "sub": "first-user",
        "email": "first@example.com",
    }

    listing = TestClient(app).get("/api/v1/vehicles?status=all").json()
    assert any(item["name"] == "Legacy" for item in listing["items"])
