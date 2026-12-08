"""Maintenance reminder CRUD, defaults, and access tests."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.models import User


def _vehicle(client: TestClient, **overrides: object) -> dict:
    payload: dict[str, object] = {
        "name": "Daily",
        "make": "Toyota",
        "model": "Corolla",
        "year": 2020,
        "starting_odometer_km": 1000,
    }
    payload.update(overrides)
    response = client.post("/api/v1/vehicles", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def _reminder(client: TestClient, vehicle_id: str, **overrides: object) -> dict:
    payload: dict[str, object] = {
        "service_type": "oil_change",
        "interval_days": 180,
        "interval_km": 10000,
    }
    payload.update(overrides)
    response = client.post(f"/api/v1/vehicles/{vehicle_id}/maintenance-reminders", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_create_defaults_baseline_from_the_vehicle(client: TestClient) -> None:
    vehicle = _vehicle(client)
    body = _reminder(client, vehicle["id"])

    assert body["service_type"] == "oil_change"
    assert body["interval_days"] == 180
    assert body["interval_km"] == 10000
    assert body["baseline_at"] == date.today().isoformat()
    assert body["baseline_odometer_km"] == 1000


def test_create_with_a_specific_due_date(client: TestClient) -> None:
    vehicle = _vehicle(client)
    body = _reminder(
        client,
        vehicle["id"],
        interval_days=None,
        interval_km=None,
        due_on="2027-03-01",
    )

    assert body["due_on"] == "2027-03-01"
    assert body["interval_days"] is None
    assert body["interval_km"] is None


def test_create_requires_a_trigger(client: TestClient) -> None:
    vehicle = _vehicle(client)
    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders",
        json={"service_type": "oil_change"},
    )
    assert response.status_code == 422


def test_update_can_switch_to_a_due_date(client: TestClient) -> None:
    vehicle = _vehicle(client)
    reminder = _reminder(client, vehicle["id"])

    patched = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders/{reminder['id']}",
        json={"due_on": "2027-01-15", "interval_days": None, "interval_km": None},
    )
    assert patched.status_code == 200
    assert patched.json()["due_on"] == "2027-01-15"
    assert patched.json()["interval_days"] is None


def test_create_accepts_an_explicit_baseline(client: TestClient) -> None:
    vehicle = _vehicle(client)
    body = _reminder(
        client,
        vehicle["id"],
        interval_days=None,
        baseline_at="2026-01-15",
        baseline_odometer_km=5000,
    )

    assert body["interval_days"] is None
    assert body["interval_km"] == 10000
    assert body["baseline_at"] == "2026-01-15"
    assert body["baseline_odometer_km"] == 5000


@pytest.mark.parametrize(
    "overrides",
    [
        {"interval_days": None, "interval_km": None},
        {"interval_days": 0},
        {"interval_days": -1},
        {"interval_km": 0},
        {"interval_km": -5},
        {"service_type": "   "},
        {"baseline_odometer_km": -1},
    ],
)
def test_create_rejects_invalid_payloads(client: TestClient, overrides: dict[str, object]) -> None:
    vehicle = _vehicle(client)
    payload: dict[str, object] = {
        "service_type": "oil_change",
        "interval_days": 180,
        "interval_km": 10000,
    }
    payload.update(overrides)
    response = client.post(f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders", json=payload)
    assert response.status_code == 422


def test_duplicate_service_type_is_rejected(client: TestClient) -> None:
    vehicle = _vehicle(client)
    _reminder(client, vehicle["id"])

    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders",
        json={"service_type": "oil_change", "interval_days": 90},
    )
    assert response.status_code == 409


def test_update_and_delete(client: TestClient) -> None:
    vehicle = _vehicle(client)
    reminder = _reminder(client, vehicle["id"])

    patched = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders/{reminder['id']}",
        json={"interval_days": 365, "interval_km": None},
    )
    assert patched.status_code == 200
    assert patched.json()["interval_days"] == 365
    assert patched.json()["interval_km"] is None

    cleared = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders/{reminder['id']}",
        json={"interval_days": None},
    )
    assert cleared.status_code == 422

    deleted = client.delete(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders/{reminder['id']}"
    )
    assert deleted.status_code == 204
    assert (
        client.get(f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders").json()["items"] == []
    )


def test_create_is_idempotent_with_a_client_id(client: TestClient) -> None:
    vehicle = _vehicle(client)
    reminder_id = "44444444-4444-4444-4444-444444444444"

    first = _reminder(client, vehicle["id"], id=reminder_id)
    second = _reminder(client, vehicle["id"], id=reminder_id)

    assert first["id"] == reminder_id
    assert second["id"] == reminder_id
    assert (
        len(client.get(f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders").json()["items"])
        == 1
    )


def test_other_users_cannot_access_reminders(
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    alice = make_user(subject="rem-alice", email="rem-alice@example.com")
    bob = make_user(subject="rem-bob", email="rem-bob@example.com")

    act_as(alice)
    vehicle = _vehicle(client)
    reminder = _reminder(client, vehicle["id"])

    act_as(bob)
    base = f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders"
    assert client.get(base).status_code == 404
    assert client.post(base, json={"service_type": "tires", "interval_days": 30}).status_code == 404
    assert client.patch(f"{base}/{reminder['id']}", json={"interval_days": 10}).status_code == 404


def test_viewer_cannot_write_editor_can(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    from app.models import VehicleMember

    owner = make_user(subject="rem-owner", email="rem-owner@example.com")
    viewer = make_user(subject="rem-viewer", email="rem-viewer@example.com")
    editor = make_user(subject="rem-editor", email="rem-editor@example.com")

    act_as(owner)
    vehicle = _vehicle(client)
    reminder = _reminder(client, vehicle["id"])
    with app.state.session_factory() as session:
        session.add(VehicleMember(vehicle_id=UUID(vehicle["id"]), user_id=viewer.id, role="viewer"))
        session.add(VehicleMember(vehicle_id=UUID(vehicle["id"]), user_id=editor.id, role="editor"))
        session.commit()

    base = f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders"
    act_as(viewer)
    assert client.get(base).status_code == 200
    assert client.patch(f"{base}/{reminder['id']}", json={"interval_days": 10}).status_code == 403

    act_as(editor)
    assert client.patch(f"{base}/{reminder['id']}", json={"interval_days": 10}).status_code == 200
