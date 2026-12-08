"""Maintenance record CRUD, validation, and access tests."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, timedelta
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.models import User


def _vehicle(client: TestClient, name: str = "Daily") -> dict:
    response = client.post(
        "/api/v1/vehicles",
        json={"name": name, "make": "Toyota", "model": "Corolla", "year": 2020},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "service_type": "oil_change",
        "performed_at": (date.today() - timedelta(days=7)).isoformat(),
        "odometer_km": 15000.0,
        "cost": 120.0,
        "vendor": "Quick Lube",
        "notes": "Synthetic 5W-30",
    }
    payload.update(overrides)
    return payload


def _record(client: TestClient, vehicle_id: str, **overrides: object) -> dict:
    response = client.post(f"/api/v1/vehicles/{vehicle_id}/maintenance", json=_payload(**overrides))
    assert response.status_code == 201, response.text
    return response.json()


def test_create_returns_full_resource(client: TestClient) -> None:
    vehicle = _vehicle(client)
    body = _record(client, vehicle["id"])

    assert UUID(body["id"])
    assert body["vehicle_id"] == vehicle["id"]
    assert body["service_type"] == "oil_change"
    assert body["odometer_km"] == 15000.0
    assert body["cost"] == 120.0
    assert body["vendor"] == "Quick Lube"
    assert body["notes"] == "Synthetic 5W-30"
    assert body["created_at"]
    assert body["updated_at"]


def test_list_is_newest_first(client: TestClient) -> None:
    vehicle = _vehicle(client)
    older = _record(
        client,
        vehicle["id"],
        performed_at=(date.today() - timedelta(days=30)).isoformat(),
        service_type="tires",
    )
    newer = _record(client, vehicle["id"], service_type="brakes")

    items = client.get(f"/api/v1/vehicles/{vehicle['id']}/maintenance").json()["items"]

    assert [item["id"] for item in items] == [newer["id"], older["id"]]


def test_update_and_delete(client: TestClient) -> None:
    vehicle = _vehicle(client)
    record = _record(client, vehicle["id"])

    patched = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance/{record['id']}",
        json={"cost": 99.5, "vendor": "  Garage  "},
    )
    assert patched.status_code == 200
    assert patched.json()["cost"] == 99.5
    assert patched.json()["vendor"] == "Garage"

    deleted = client.delete(f"/api/v1/vehicles/{vehicle['id']}/maintenance/{record['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}/maintenance").json()["items"] == []


def test_optional_fields_may_be_null(client: TestClient) -> None:
    vehicle = _vehicle(client)
    body = _record(client, vehicle["id"], cost=None, vendor=None, notes=None)

    assert body["cost"] is None
    assert body["vendor"] is None
    assert body["notes"] is None


@pytest.mark.parametrize(
    "overrides",
    [
        {"service_type": "   "},
        {"service_type": "x" * 81},
        {"performed_at": (date.today() + timedelta(days=1)).isoformat()},
        {"odometer_km": -1},
        {"cost": -0.01},
        {"vendor": "x" * 81},
        {"notes": "x" * 2001},
    ],
)
def test_create_rejects_invalid_payloads(client: TestClient, overrides: dict[str, object]) -> None:
    vehicle = _vehicle(client)
    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance",
        json=_payload(**overrides),
    )
    assert response.status_code == 422


def test_create_is_idempotent_with_a_client_id(client: TestClient) -> None:
    vehicle = _vehicle(client)
    record_id = "33333333-3333-3333-3333-333333333333"

    first = _record(client, vehicle["id"], id=record_id)
    second = _record(client, vehicle["id"], id=record_id)

    assert first["id"] == record_id
    assert second["id"] == record_id
    assert len(client.get(f"/api/v1/vehicles/{vehicle['id']}/maintenance").json()["items"]) == 1


def test_other_users_cannot_read_or_write(
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    alice = make_user(subject="maint-alice", email="maint-alice@example.com")
    bob = make_user(subject="maint-bob", email="maint-bob@example.com")

    act_as(alice)
    vehicle = _vehicle(client)
    record = _record(client, vehicle["id"])

    act_as(bob)
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}/maintenance").status_code == 404
    assert (
        client.post(f"/api/v1/vehicles/{vehicle['id']}/maintenance", json=_payload()).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/vehicles/{vehicle['id']}/maintenance/{record['id']}",
            json={"cost": 1},
        ).status_code
        == 404
    )


def test_viewer_is_read_only_editor_can_write(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    from app.models import VehicleMember

    owner = make_user(subject="maint-owner", email="maint-owner@example.com")
    viewer = make_user(subject="maint-viewer", email="maint-viewer@example.com")
    editor = make_user(subject="maint-editor", email="maint-editor@example.com")

    act_as(owner)
    vehicle = _vehicle(client)
    record = _record(client, vehicle["id"])
    with app.state.session_factory() as session:
        session.add(VehicleMember(vehicle_id=UUID(vehicle["id"]), user_id=viewer.id, role="viewer"))
        session.add(VehicleMember(vehicle_id=UUID(vehicle["id"]), user_id=editor.id, role="editor"))
        session.commit()

    act_as(viewer)
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}/maintenance").status_code == 200
    assert (
        client.post(f"/api/v1/vehicles/{vehicle['id']}/maintenance", json=_payload()).status_code
        == 403
    )

    act_as(editor)
    assert (
        client.patch(
            f"/api/v1/vehicles/{vehicle['id']}/maintenance/{record['id']}",
            json={"cost": 10},
        ).status_code
        == 200
    )
