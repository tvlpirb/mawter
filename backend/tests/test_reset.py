"""Account data reset: delete only the caller's data, keep the account."""

from __future__ import annotations

from collections.abc import Callable
from uuid import UUID, uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import (
    Attachment,
    FillUp,
    SyncConflict,
    SyncOperation,
    User,
    Vehicle,
    VehicleMember,
)


def _vehicle(name: str) -> dict[str, object]:
    return {"name": name, "make": "Toyota", "model": "Corolla", "year": 2020}


def _fill_up() -> dict[str, object]:
    return {
        "filled_at": "2026-12-01T10:00:00",
        "odometer_km": 1200,
        "volume_l": 40,
        "price_per_liter": 1.5,
    }


def test_clear_account_data_deletes_only_the_callers_records(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    alice = make_user(subject="reset-alice", email="reset-alice@example.com")
    bob = make_user(subject="reset-bob", email="reset-bob@example.com")

    act_as(alice)
    alice_vehicle = client.post("/api/v1/vehicles", json=_vehicle("Alice car")).json()
    alice_fill = client.post(
        f"/api/v1/vehicles/{alice_vehicle['id']}/fill-ups", json=_fill_up()
    ).json()

    act_as(bob)
    bob_vehicle = client.post("/api/v1/vehicles", json=_vehicle("Bob car")).json()
    bob_fill = client.post(f"/api/v1/vehicles/{bob_vehicle['id']}/fill-ups", json=_fill_up()).json()

    # Alice is a member of Bob's vehicle; the reset must drop only her
    # membership, not Bob's vehicle.
    with app.state.session_factory() as session:
        session.add(
            VehicleMember(
                vehicle_id=UUID(bob_vehicle["id"]),
                user_id=alice.id,
                role="viewer",
            )
        )
        session.add(
            Attachment(
                owner_id=alice.id,
                vehicle_id=UUID(alice_vehicle["id"]),
                entity_type="vehicle",
                entity_id=UUID(alice_vehicle["id"]),
                kind="document",
                filename="receipt.pdf",
                mime_type="application/pdf",
                size_bytes=12,
                sha256="a" * 64,
            )
        )
        session.add(SyncOperation(user_id=alice.id, operation_id=uuid4(), result=None))
        session.add(
            SyncConflict(
                user_id=alice.id,
                entity="fill_up",
                entity_id=UUID(alice_fill["id"]),
                vehicle_id=UUID(alice_vehicle["id"]),
                action="update",
                status="open",
            )
        )
        session.commit()

    act_as(alice)
    response = client.delete("/api/v1/account/data")
    assert response.status_code == 204, response.text

    with app.state.session_factory() as session:
        alice_row = session.get(User, alice.id)
        assert alice_row is not None
        assert alice_row.access_version == 1
        assert alice_row.last_sync_at is None

        assert session.get(Vehicle, UUID(alice_vehicle["id"])) is None
        assert session.get(FillUp, UUID(alice_fill["id"])) is None
        assert (
            session.scalar(select(VehicleMember).where(VehicleMember.user_id == alice.id)) is None
        )
        assert session.scalar(select(Attachment).where(Attachment.owner_id == alice.id)) is None
        assert (
            session.scalar(select(SyncOperation).where(SyncOperation.user_id == alice.id)) is None
        )
        assert session.scalar(select(SyncConflict).where(SyncConflict.user_id == alice.id)) is None

        # Bob's data is untouched.
        assert session.get(Vehicle, UUID(bob_vehicle["id"])) is not None
        assert session.get(FillUp, UUID(bob_fill["id"])) is not None

    act_as(alice)
    assert client.get("/api/v1/vehicles?status=all").json()["items"] == []


def test_clear_account_data_bumps_member_access_versions(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    alice = make_user(subject="reset-owner", email="reset-owner@example.com")
    bob = make_user(subject="reset-member", email="reset-member@example.com")

    act_as(alice)
    vehicle = client.post("/api/v1/vehicles", json=_vehicle("Shared")).json()
    with app.state.session_factory() as session:
        session.add(
            VehicleMember(
                vehicle_id=UUID(vehicle["id"]),
                user_id=bob.id,
                role="viewer",
            )
        )
        session.commit()
        before = session.get(User, bob.id).access_version

    act_as(alice)
    assert client.delete("/api/v1/account/data").status_code == 204

    with app.state.session_factory() as session:
        assert session.get(User, bob.id).access_version == before + 1
