"""Tests for fill-up create, list, update, delete, and ordering rules."""

from __future__ import annotations

from datetime import datetime, timedelta
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.models import FillUp


def _filled_at(days_ago: int, hour: int = 10) -> str:
    value = datetime.now() - timedelta(days=days_ago)
    return value.replace(hour=hour, minute=0, second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M:%S")


def _vehicle(client: TestClient, **overrides: object) -> dict:
    payload: dict[str, object] = {
        "name": "Daily",
        "make": "Toyota",
        "model": "Corolla",
        "year": 2020,
    }
    payload.update(overrides)
    response = client.post("/api/v1/vehicles", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def _fill_up(client: TestClient, vehicle_id: str, **overrides: object) -> dict:
    payload: dict[str, object] = {
        "filled_at": _filled_at(5),
        "odometer_km": 1000.0,
        "volume_l": 40.0,
        "price_per_liter": 1.5,
    }
    payload.update(overrides)
    response = client.post(f"/api/v1/vehicles/{vehicle_id}/fill-ups", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_create_fill_up_returns_full_resource(client: TestClient) -> None:
    vehicle = _vehicle(client)
    body = _fill_up(client, vehicle["id"])

    assert UUID(body["id"])
    assert body["vehicle_id"] == vehicle["id"]
    assert body["filled_at"].startswith(_filled_at(5)[:10])
    assert body["odometer_km"] == 1000.0
    assert body["volume_l"] == 40.0
    assert body["price_per_liter"] == 1.5
    assert body["is_partial"] is False
    assert body["station"] is None
    assert body["notes"] is None
    assert body["created_at"]
    assert body["updated_at"]


def test_create_with_client_supplied_id_is_idempotent(client: TestClient) -> None:
    vehicle = _vehicle(client)
    fill_up_id = "22222222-2222-2222-2222-222222222222"

    first = _fill_up(client, vehicle["id"], id=fill_up_id)
    assert first["id"] == fill_up_id

    replay = _fill_up(client, vehicle["id"], id=fill_up_id)
    assert replay["id"] == fill_up_id

    listing = client.get(f"/api/v1/vehicles/{vehicle['id']}/fill-ups").json()
    assert len(listing["items"]) == 1


def test_create_accepts_optional_fields(client: TestClient) -> None:
    vehicle = _vehicle(client)
    body = _fill_up(
        client,
        vehicle["id"],
        is_partial=True,
        station="Shell",
        notes="  Regular  ",
    )

    assert body["is_partial"] is True
    assert body["station"] == "Shell"
    assert body["notes"] == "Regular"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"filled_at": _filled_at(5)},
        {"filled_at": _filled_at(5), "odometer_km": 1000},
        {"filled_at": _filled_at(5), "odometer_km": 1000, "volume_l": 40},
        {"filled_at": _filled_at(5), "odometer_km": -1, "volume_l": 40, "price_per_liter": 1.5},
        {"filled_at": _filled_at(5), "odometer_km": 1000, "volume_l": 0, "price_per_liter": 1.5},
        {"filled_at": _filled_at(5), "odometer_km": 1000, "volume_l": 40, "price_per_liter": 0},
        {"filled_at": _filled_at(5), "odometer_km": 1000, "volume_l": 40, "price_per_liter": -5},
        {
            "filled_at": _filled_at(5),
            "odometer_km": 1000,
            "volume_l": 40,
            "price_per_liter": 1.5,
            "station": "x" * 81,
        },
        {
            "filled_at": _filled_at(5),
            "odometer_km": 1000,
            "volume_l": 40,
            "price_per_liter": 1.5,
            "notes": "x" * 2001,
        },
        {
            "filled_at": "2099-01-01T10:00:00",
            "odometer_km": 1000,
            "volume_l": 40,
            "price_per_liter": 1.5,
        },
        {
            "filled_at": _filled_at(5),
            "odometer_km": 1000,
            "volume_l": 40,
            "price_per_liter": 1.5,
            "unknown": True,
        },
    ],
)
def test_create_rejects_invalid_payloads(client: TestClient, payload: dict[str, object]) -> None:
    vehicle = _vehicle(client)

    response = client.post(f"/api/v1/vehicles/{vehicle['id']}/fill-ups", json=payload)

    assert response.status_code == 422


def test_list_newest_first(client: TestClient) -> None:
    vehicle = _vehicle(client)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(10), odometer_km=1000)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(1), odometer_km=1200)

    response = client.get(f"/api/v1/vehicles/{vehicle['id']}/fill-ups")

    assert response.status_code == 200
    items = response.json()["items"]
    assert [item["odometer_km"] for item in items] == [1200.0, 1000.0]


def test_update_is_partial(client: TestClient) -> None:
    vehicle = _vehicle(client)
    fill_up = _fill_up(client, vehicle["id"])

    response = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups/{fill_up['id']}",
        json={"notes": "Updated", "is_partial": True},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["notes"] == "Updated"
    assert body["is_partial"] is True
    assert body["odometer_km"] == 1000.0


def test_delete_fill_up(client: TestClient) -> None:
    vehicle = _vehicle(client)
    fill_up = _fill_up(client, vehicle["id"])

    response = client.delete(f"/api/v1/vehicles/{vehicle['id']}/fill-ups/{fill_up['id']}")

    assert response.status_code == 204
    items = client.get(f"/api/v1/vehicles/{vehicle['id']}/fill-ups").json()["items"]
    assert items == []


def test_missing_vehicle_is_404(client: TestClient) -> None:
    missing = "00000000-0000-0000-0000-000000000000"

    assert client.get(f"/api/v1/vehicles/{missing}/fill-ups").status_code == 404
    create = client.post(
        f"/api/v1/vehicles/{missing}/fill-ups",
        json={
            "filled_at": _filled_at(5),
            "odometer_km": 1000,
            "volume_l": 40,
            "price_per_liter": 1.5,
        },
    )
    assert create.status_code == 404


def test_missing_fill_up_is_404(client: TestClient) -> None:
    vehicle = _vehicle(client)
    missing = "00000000-0000-0000-0000-000000000000"

    patch = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups/{missing}", json={"notes": "x"}
    )
    assert patch.status_code == 404
    delete = client.delete(f"/api/v1/vehicles/{vehicle['id']}/fill-ups/{missing}")
    assert delete.status_code == 404


def test_fill_up_is_scoped_to_vehicle(client: TestClient) -> None:
    vehicle_a = _vehicle(client)
    vehicle_b = _vehicle(client, name="Other")
    fill_up = _fill_up(client, vehicle_a["id"])

    patch = client.patch(
        f"/api/v1/vehicles/{vehicle_b['id']}/fill-ups/{fill_up['id']}", json={"notes": "x"}
    )
    assert patch.status_code == 404
    delete = client.delete(f"/api/v1/vehicles/{vehicle_b['id']}/fill-ups/{fill_up['id']}")
    assert delete.status_code == 404


def test_rejects_odometer_below_previous(client: TestClient) -> None:
    vehicle = _vehicle(client)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(10), odometer_km=1000)

    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json={
            "filled_at": _filled_at(1),
            "odometer_km": 999,
            "volume_l": 40,
            "price_per_liter": 1.5,
        },
    )

    assert response.status_code == 409


def test_rejects_odometer_equal_to_previous(client: TestClient) -> None:
    vehicle = _vehicle(client)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(10), odometer_km=1000)

    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json={
            "filled_at": _filled_at(1),
            "odometer_km": 1000,
            "volume_l": 40,
            "price_per_liter": 1.5,
        },
    )

    assert response.status_code == 409


def test_allows_backdated_entry_between_existing(client: TestClient) -> None:
    vehicle = _vehicle(client)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(20), odometer_km=1000)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(5), odometer_km=1500)

    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json={
            "filled_at": _filled_at(10),
            "odometer_km": 1200,
            "volume_l": 40,
            "price_per_liter": 1.5,
        },
    )

    assert response.status_code == 201


def test_rejects_backdated_entry_that_breaks_order(client: TestClient) -> None:
    vehicle = _vehicle(client)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(20), odometer_km=1000)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(5), odometer_km=1500)

    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json={
            "filled_at": _filled_at(10),
            "odometer_km": 1600,
            "volume_l": 40,
            "price_per_liter": 1.5,
        },
    )

    assert response.status_code == 409


def test_rejects_duplicate_date_and_odometer(client: TestClient) -> None:
    vehicle = _vehicle(client)
    _fill_up(client, vehicle["id"], filled_at=_filled_at(5), odometer_km=1000)

    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json={
            "filled_at": _filled_at(5),
            "odometer_km": 1000,
            "volume_l": 20,
            "price_per_liter": 1.5,
        },
    )

    assert response.status_code == 409


def test_vehicle_delete_cascades_to_fill_ups(app, client: TestClient) -> None:
    vehicle = _vehicle(client)
    _fill_up(client, vehicle["id"])
    _fill_up(client, vehicle["id"], filled_at=_filled_at(1), odometer_km=1200)

    client.post(f"/api/v1/vehicles/{vehicle['id']}/archive")
    assert client.delete(f"/api/v1/vehicles/{vehicle['id']}").status_code == 204

    # The vehicle is tombstoned and hidden; children stay for the client to
    # prune after the sync access reset.
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}").status_code == 404
    assert client.get("/api/v1/vehicles?status=all").json()["items"] == []
    with app.state.session_factory() as session:
        count = session.scalar(
            select(func.count()).select_from(FillUp).where(FillUp.vehicle_id == UUID(vehicle["id"]))
        )
    assert count == 2


def test_offset_timestamps_are_normalized_to_utc(client: TestClient) -> None:
    vehicle = _vehicle(client)
    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json={
            "filled_at": "2026-12-01T10:00:00+02:00",
            "odometer_km": 1000.0,
            "volume_l": 40.0,
            "price_per_liter": 1.5,
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["filled_at"] == "2026-12-01T08:00:00"


def test_patch_rejects_null_is_partial(client: TestClient) -> None:
    vehicle = _vehicle(client)
    fill_up = _fill_up(client, vehicle["id"])

    response = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups/{fill_up['id']}",
        json={"is_partial": None},
    )
    assert response.status_code == 422
