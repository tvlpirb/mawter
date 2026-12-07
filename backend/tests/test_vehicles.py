"""Tests for vehicle CRUD, archive, restore, and permanent deletion."""

from __future__ import annotations

from uuid import UUID

import pytest
from fastapi.testclient import TestClient

from app.schemas import max_vehicle_year


def _vehicle(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "name": "Daily driver",
        "make": "Toyota",
        "model": "Corolla",
        "year": 2020,
    }
    payload.update(overrides)
    return payload


def _create(client: TestClient, **overrides: object) -> dict:
    response = client.post("/api/v1/vehicles", json=_vehicle(**overrides))
    assert response.status_code == 201, response.text
    return response.json()


def test_create_vehicle_returns_full_resource(client: TestClient) -> None:
    body = _create(client)

    assert UUID(body["id"])
    assert body["name"] == "Daily driver"
    assert body["make"] == "Toyota"
    assert body["model"] == "Corolla"
    assert body["year"] == 2020
    assert body["license_plate"] is None
    assert body["starting_odometer_km"] is None
    assert body["notes"] is None
    assert body["archived_at"] is None
    assert body["created_at"]
    assert body["updated_at"]


def test_create_with_client_supplied_id_is_idempotent(client: TestClient) -> None:
    vehicle_id = "11111111-1111-1111-1111-111111111111"

    first = _create(client, id=vehicle_id)
    assert first["id"] == vehicle_id

    replay = client.post("/api/v1/vehicles", json=_vehicle(id=vehicle_id))
    assert replay.status_code == 201
    assert replay.json()["id"] == vehicle_id

    listing = client.get("/api/v1/vehicles?status=all").json()
    assert len(listing["items"]) == 1


def test_create_trims_and_accepts_optional_fields(client: TestClient) -> None:
    body = _create(
        client,
        name="  Weekend  ",
        license_plate="  ABC-123  ",
        starting_odometer_km=1500.5,
        notes="  Garage kept  ",
    )

    assert body["name"] == "Weekend"
    assert body["license_plate"] == "ABC-123"
    assert body["starting_odometer_km"] == 1500.5
    assert body["notes"] == "Garage kept"


def test_create_accepts_empty_optional_strings_as_none(client: TestClient) -> None:
    body = _create(client, license_plate="   ", notes="")

    assert body["license_plate"] is None
    assert body["notes"] is None


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"name": "Only a name"},
        _vehicle(name=""),
        _vehicle(name="   "),
        _vehicle(make=""),
        _vehicle(model=""),
        _vehicle(year=1885),
        _vehicle(year=max_vehicle_year() + 1),
        _vehicle(starting_odometer_km=-1),
        _vehicle(license_plate="x" * 33),
        _vehicle(notes="x" * 2001),
        {**_vehicle(), "unknown": True},
    ],
)
def test_create_rejects_invalid_payloads(client: TestClient, payload: dict[str, object]) -> None:
    response = client.post("/api/v1/vehicles", json=payload)

    assert response.status_code == 422


def test_duplicate_names_are_allowed(client: TestClient) -> None:
    first = _create(client, name="Same name")
    second = _create(client, name="Same name")

    assert first["id"] != second["id"]


def test_list_defaults_to_active_and_sorts_by_recent_update(
    client: TestClient,
) -> None:
    alpha = _create(client, name="Alpha")
    beta = _create(client, name="Beta")

    updated = client.patch(f"/api/v1/vehicles/{alpha['id']}", json={"notes": "Just updated"})
    assert updated.status_code == 200

    response = client.get("/api/v1/vehicles")

    assert response.status_code == 200
    items = response.json()["items"]
    assert [item["id"] for item in items] == [alpha["id"], beta["id"]]
    assert [item["name"] for item in items] == ["Alpha", "Beta"]


def test_archive_filters_and_restore(client: TestClient) -> None:
    active = _create(client, name="Active")
    archived = _create(client, name="Archived")

    archived_response = client.post(f"/api/v1/vehicles/{archived['id']}/archive")
    assert archived_response.status_code == 200
    assert archived_response.json()["archived_at"] is not None

    active_ids = {item["id"] for item in client.get("/api/v1/vehicles").json()["items"]}
    assert active_ids == {active["id"]}

    archived_ids = {
        item["id"]
        for item in client.get("/api/v1/vehicles", params={"status": "archived"}).json()["items"]
    }
    assert archived_ids == {archived["id"]}

    all_ids = {
        item["id"]
        for item in client.get("/api/v1/vehicles", params={"status": "all"}).json()["items"]
    }
    assert all_ids == {active["id"], archived["id"]}

    restored = client.post(f"/api/v1/vehicles/{archived['id']}/restore")
    assert restored.status_code == 200
    assert restored.json()["archived_at"] is None
    restored_ids = {item["id"] for item in client.get("/api/v1/vehicles").json()["items"]}
    assert restored_ids == {active["id"], archived["id"]}


def test_archive_and_restore_are_idempotent(client: TestClient) -> None:
    vehicle = _create(client)

    first_archive = client.post(f"/api/v1/vehicles/{vehicle['id']}/archive").json()
    second_archive = client.post(f"/api/v1/vehicles/{vehicle['id']}/archive").json()
    assert first_archive["archived_at"] == second_archive["archived_at"]

    first_restore = client.post(f"/api/v1/vehicles/{vehicle['id']}/restore").json()
    second_restore = client.post(f"/api/v1/vehicles/{vehicle['id']}/restore").json()
    assert first_restore["archived_at"] is None
    assert second_restore["archived_at"] is None


def test_get_vehicle_and_missing_vehicle(client: TestClient) -> None:
    vehicle = _create(client)

    response = client.get(f"/api/v1/vehicles/{vehicle['id']}")
    assert response.status_code == 200
    assert response.json()["id"] == vehicle["id"]

    missing = client.get("/api/v1/vehicles/00000000-0000-0000-0000-000000000000")
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Vehicle not found"


def test_invalid_uuid_is_rejected(client: TestClient) -> None:
    response = client.get("/api/v1/vehicles/not-a-uuid")

    assert response.status_code == 422


def test_invalid_status_filter_is_rejected(client: TestClient) -> None:
    response = client.get("/api/v1/vehicles", params={"status": "bogus"})

    assert response.status_code == 422


def test_patch_is_partial_and_can_clear_optional_fields(
    client: TestClient,
) -> None:
    vehicle = _create(
        client,
        license_plate="ABC-123",
        starting_odometer_km=1000,
        notes="Original note",
    )

    renamed = client.patch(f"/api/v1/vehicles/{vehicle['id']}", json={"name": "Renamed"})
    assert renamed.status_code == 200
    body = renamed.json()
    assert body["name"] == "Renamed"
    assert body["make"] == vehicle["make"]
    assert body["license_plate"] == "ABC-123"

    cleared = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}",
        json={
            "license_plate": None,
            "starting_odometer_km": None,
            "notes": None,
        },
    )
    assert cleared.status_code == 200
    assert cleared.json()["license_plate"] is None
    assert cleared.json()["starting_odometer_km"] is None
    assert cleared.json()["notes"] is None


@pytest.mark.parametrize("field", ["name", "make", "model", "year"])
def test_patch_rejects_null_for_required_fields(client: TestClient, field: str) -> None:
    vehicle = _create(client)

    response = client.patch(f"/api/v1/vehicles/{vehicle['id']}", json={field: None})

    assert response.status_code == 422


def test_delete_requires_archive_first(client: TestClient) -> None:
    vehicle = _create(client)

    response = client.delete(f"/api/v1/vehicles/{vehicle['id']}")

    assert response.status_code == 409
    assert response.json()["detail"].startswith("Archive the vehicle")
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}").status_code == 200


def test_archived_vehicle_can_be_permanently_deleted(client: TestClient) -> None:
    vehicle = _create(client)
    client.post(f"/api/v1/vehicles/{vehicle['id']}/archive")

    response = client.delete(f"/api/v1/vehicles/{vehicle['id']}")

    assert response.status_code == 204
    assert response.content == b""
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}").status_code == 404
    assert client.get("/api/v1/vehicles", params={"status": "all"}).json()["items"] == []


def test_delete_missing_vehicle_is_404(client: TestClient) -> None:
    response = client.delete("/api/v1/vehicles/00000000-0000-0000-0000-000000000000")

    assert response.status_code == 404
