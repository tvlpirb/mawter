"""Sync protocol tests: revisions, pull, push, conflicts, quarantine, access."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.access import bump_user_access_versions, bump_vehicle_access_versions
from app.models import (
    FillUp,
    SyncConflict,
    SyncCounter,
    SyncOperation,
    User,
    Vehicle,
    VehicleMember,
)
from app.sync import PUSH_MAX_BYTES

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _vehicle_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "name": "Daily driver",
        "make": "Toyota",
        "model": "Corolla",
        "year": 2020,
        "license_plate": None,
        "starting_odometer_km": 1000.0,
        "notes": None,
    }
    payload.update(overrides)
    return payload


def _fill_up_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "filled_at": "2026-12-01T10:00:00",
        "odometer_km": 1200.0,
        "volume_l": 40.0,
        "price_per_liter": 1.5,
        "is_partial": False,
        "station": None,
        "notes": None,
    }
    payload.update(overrides)
    return payload


def _maintenance_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "service_type": "oil_change",
        "service_types": ["oil_change", "oil_filter"],
        "performed_at": date.today().isoformat(),
        "odometer_km": 1300.0,
        "cost": 80.0,
        "vendor": "Garage",
        "notes": None,
        "items": [{"name": "Oil", "cost": 60.0}, {"name": "Filter", "cost": 20.0}],
    }
    payload.update(overrides)
    return payload


def _reminder_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "service_type": "oil_change",
        "interval_days": 365,
        "interval_km": 10000.0,
        "due_on": None,
        "baseline_at": date.today().isoformat(),
        "baseline_odometer_km": 1000.0,
    }
    payload.update(overrides)
    return payload


def _op(
    entity: str,
    action: str,
    entity_id: str,
    *,
    vehicle_id: str | None = None,
    payload: dict[str, Any] | None = None,
    base_revision: int | None = None,
    operation_id: str | None = None,
) -> dict[str, Any]:
    return {
        "operation_id": operation_id or str(uuid4()),
        "entity": entity,
        "action": action,
        "entity_id": entity_id,
        "vehicle_id": vehicle_id,
        "base_revision": base_revision,
        "payload": payload,
    }


def _push(client: TestClient, operations: list[dict[str, Any]]) -> list[dict[str, Any]]:
    response = client.post("/api/v1/sync/push", json={"operations": operations})
    assert response.status_code == 200, response.text
    return response.json()["results"]


def _pull(
    client: TestClient,
    *,
    cursor: int | str | None = None,
    access_version: int | None = None,
    limit: int | None = None,
) -> dict[str, Any]:
    params: dict[str, Any] = {}
    if cursor is not None:
        params["cursor"] = cursor
    if access_version is not None:
        params["access_version"] = access_version
    if limit is not None:
        params["limit"] = limit
    response = client.get("/api/v1/sync/pull", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _create_vehicle(client: TestClient, **overrides: Any) -> dict[str, Any]:
    vehicle_id = overrides.pop("id", None) or str(uuid4())
    results = _push(
        client, [_op("vehicle", "create", vehicle_id, payload=_vehicle_payload(**overrides))]
    )
    assert results[0]["status"] == "applied", results[0]
    return results[0]["record"]


def _new_user(
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
    subject: str,
    email: str,
) -> User:
    user = make_user(subject=subject, email=email)
    act_as(user)
    return user


def _add_member(app: FastAPI, vehicle_id: str, user: User, role: str) -> None:
    """Share a vehicle directly; there is no membership API yet."""
    with app.state.session_factory() as session:
        session.add(VehicleMember(vehicle_id=UUID(vehicle_id), user_id=user.id, role=role))
        session.commit()


# ---------------------------------------------------------------------------
# Revisions
# ---------------------------------------------------------------------------


def test_every_create_allocates_a_unique_revision(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    vehicle_id = vehicle["id"]
    fill_up = _push(
        client,
        [_op("fill_up", "create", str(uuid4()), vehicle_id=vehicle_id, payload=_fill_up_payload())],
    )[0]
    maintenance = _push(
        client,
        [
            _op(
                "maintenance",
                "create",
                str(uuid4()),
                vehicle_id=vehicle_id,
                payload=_maintenance_payload(),
            )
        ],
    )[0]
    reminder = _push(
        client,
        [
            _op(
                "reminder",
                "create",
                str(uuid4()),
                vehicle_id=vehicle_id,
                payload=_reminder_payload(),
            )
        ],
    )[0]

    revisions = [
        vehicle["server_revision"],
        fill_up["revision"],
        maintenance["revision"],
        reminder["revision"],
    ]
    assert all(revision and revision > 0 for revision in revisions)
    assert len(set(revisions)) == 4
    assert revisions == sorted(revisions)


def test_rest_creates_also_allocate_revisions(client: TestClient) -> None:
    created = client.post(
        "/api/v1/vehicles",
        json={"name": "Car", "make": "Honda", "model": "Civic", "year": 2020},
    )
    assert created.status_code == 201
    assert created.json()["server_revision"] > 0

    second = client.post(
        "/api/v1/vehicles",
        json={"name": "Car 2", "make": "Honda", "model": "Civic", "year": 2021},
    )
    assert second.json()["server_revision"] > created.json()["server_revision"]


def test_lazy_counter_initialises_on_an_empty_create_all_database(
    app: FastAPI, client: TestClient
) -> None:
    with app.state.session_factory() as session:
        assert session.scalar(select(func.count()).select_from(SyncCounter)) == 0
    vehicle = _create_vehicle(client)
    assert vehicle["server_revision"] == 1


def test_maintenance_and_reminder_snapshots_round_trip(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    record_id = str(uuid4())
    create = _op(
        "maintenance",
        "create",
        record_id,
        vehicle_id=vehicle["id"],
        payload=_maintenance_payload(),
    )
    created = _push(client, [create])[0]
    assert created["status"] == "applied", created
    assert created["record"]["service_types"] == ["oil_change", "oil_filter"]

    duplicate = _push(client, [{**create, "operation_id": str(uuid4())}])[0]
    assert duplicate["status"] == "duplicate"

    updated = _push(
        client,
        [
            _op(
                "maintenance",
                "update",
                record_id,
                vehicle_id=vehicle["id"],
                payload=_maintenance_payload(
                    cost=100.0,
                    items=[{"name": "Oil", "cost": 100.0}],
                ),
                base_revision=created["revision"],
            )
        ],
    )[0]
    assert updated["status"] == "applied", updated
    assert updated["record"]["cost"] == 100.0

    reminder_id = str(uuid4())
    reminder = _op(
        "reminder",
        "create",
        reminder_id,
        vehicle_id=vehicle["id"],
        payload=_reminder_payload(),
    )
    created_reminder = _push(client, [reminder])[0]
    assert created_reminder["status"] == "applied", created_reminder
    assert _push(client, [{**reminder, "operation_id": str(uuid4())}])[0]["status"] == "duplicate"

    second = _push(
        client,
        [
            _op(
                "reminder",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_reminder_payload(),
            )
        ],
    )[0]
    assert second["status"] == "rejected"
    assert second["code"] == "validation_failed"


# ---------------------------------------------------------------------------
# Pull
# ---------------------------------------------------------------------------


def test_first_pull_returns_scope_changes_and_cursor_then_nothing(
    client: TestClient,
) -> None:
    vehicle = _create_vehicle(client)
    fill_up = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(),
            )
        ],
    )[0]

    first = _pull(client)
    assert first["reset_required"] is False
    assert first["scope"] == [vehicle["id"]]
    assert first["access_version"] == 0
    assert first["next_cursor"] == fill_up["revision"]
    entities = {(change["entity"], change["id"]) for change in first["changes"]}
    assert ("vehicle", vehicle["id"]) in entities
    assert ("fill_up", fill_up["record"]["id"]) in entities
    assert all(change["deleted"] is False for change in first["changes"])

    second = _pull(client, cursor=first["next_cursor"])
    assert second["changes"] == []
    assert second["next_cursor"] == first["next_cursor"]


def test_pull_paginates_and_reports_more(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    for odometer in (1100.0, 1200.0, 1300.0):
        _push(
            client,
            [
                _op(
                    "fill_up",
                    "create",
                    str(uuid4()),
                    vehicle_id=vehicle["id"],
                    payload=_fill_up_payload(odometer_km=odometer),
                )
            ],
        )

    first = _pull(client, limit=2)
    assert len(first["changes"]) == 2
    assert first["has_more"] is True

    second = _pull(client, cursor=first["next_cursor"], limit=2)
    assert len(second["changes"]) == 2
    assert second["changes"][-1]["revision"] > first["changes"][-1]["revision"]
    assert second["has_more"] is False


def test_child_tombstones_are_delivered(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    fill_up = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(),
            )
        ],
    )[0]["record"]
    deleted = _push(
        client,
        [
            _op(
                "fill_up",
                "delete",
                fill_up["id"],
                vehicle_id=vehicle["id"],
                base_revision=fill_up["server_revision"],
            )
        ],
    )[0]
    assert deleted["status"] == "applied"

    pull = _pull(client)
    tombstone = next(
        change
        for change in pull["changes"]
        if change["entity"] == "fill_up" and change["id"] == fill_up["id"]
    )
    assert tombstone["deleted"] is True
    assert tombstone["payload"] is None


def test_vehicle_delete_is_an_access_reset_not_a_change(app: FastAPI, client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    client.post(f"/api/v1/vehicles/{vehicle['id']}/archive")
    assert client.delete(f"/api/v1/vehicles/{vehicle['id']}").status_code == 204

    with app.state.session_factory() as session:
        user = session.scalar(select(User))
        assert user is not None
        access_version = user.access_version

    pull = _pull(client, access_version=0)
    assert pull["reset_required"] is True
    assert pull["scope"] == []
    assert pull["changes"] == []
    assert pull["access_version"] == access_version

    fresh = _pull(client)
    assert fresh["reset_required"] is False
    assert fresh["scope"] == []
    assert all(change["entity"] != "vehicle" for change in fresh["changes"])


def test_pull_scope_filters_member_vehicles(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    owner = make_user(subject="owner", email="owner@example.com")
    act_as(owner)
    owned = _create_vehicle(client, name="Owned")
    _create_vehicle(client, name="Second")

    member = make_user(subject="member", email="member@example.com")
    with app.state.session_factory() as session:
        session.add(VehicleMember(vehicle_id=UUID(owned["id"]), user_id=member.id, role="viewer"))
        session.commit()

    act_as(member)
    pull = _pull(client)
    assert pull["scope"] == [owned["id"]]
    assert {change["id"] for change in pull["changes"]} == {owned["id"]}


# ---------------------------------------------------------------------------
# Push matrix
# ---------------------------------------------------------------------------


def test_create_existing_record_outcomes(client: TestClient) -> None:
    vehicle = _create_vehicle(client)

    duplicate = _push(
        client,
        [
            _op(
                "vehicle",
                "create",
                vehicle["id"],
                payload=_vehicle_payload(),
            )
        ],
    )[0]
    assert duplicate["status"] == "duplicate"
    assert duplicate["record"]["id"] == vehicle["id"]

    conflict = _push(
        client,
        [
            _op(
                "vehicle",
                "create",
                vehicle["id"],
                payload=_vehicle_payload(name="Different"),
            )
        ],
    )[0]
    assert conflict["status"] == "conflict"
    assert conflict["conflict"]["server_payload"]["name"] == "Daily driver"
    assert conflict["conflict"]["incoming_payload"]["name"] == "Different"


def test_create_against_a_tombstone_conflicts_but_rest_create_resurrects(
    app: FastAPI, client: TestClient
) -> None:
    vehicle = _create_vehicle(client)
    fill_up = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(),
            )
        ],
    )[0]["record"]
    _push(
        client,
        [
            _op(
                "fill_up",
                "delete",
                fill_up["id"],
                vehicle_id=vehicle["id"],
                base_revision=fill_up["server_revision"],
            )
        ],
    )

    conflict = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                fill_up["id"],
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(),
            )
        ],
    )[0]
    assert conflict["status"] == "conflict"
    assert conflict["conflict"]["server_deleted"] is True

    # The legacy idempotent create path resurrects the tombstone.
    resurrected = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json={"id": fill_up["id"], **_fill_up_payload()},
    )
    assert resurrected.status_code == 201
    assert resurrected.json()["server_revision"] > fill_up["server_revision"]


def test_update_matrix(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    revision = vehicle["server_revision"]

    missing = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                str(uuid4()),
                payload=_vehicle_payload(),
                base_revision=1,
            )
        ],
    )[0]
    assert missing["status"] == "rejected"
    assert missing["code"] == "missing_record"

    stale = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle["id"],
                payload=_vehicle_payload(name="New name"),
                base_revision=revision - 1,
            )
        ],
    )[0]
    assert stale["status"] == "conflict"

    applied = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle["id"],
                payload=_vehicle_payload(name="New name"),
                base_revision=revision,
            )
        ],
    )[0]
    assert applied["status"] == "applied"
    assert applied["record"]["name"] == "New name"
    assert applied["revision"] > revision

    noop = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle["id"],
                payload=_vehicle_payload(name="New name"),
                base_revision=max(revision - 5, 0),
            )
        ],
    )[0]
    assert noop["status"] == "duplicate"


def test_delete_matrix(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    missing = _push(
        client,
        [_op("vehicle", "delete", str(uuid4()), base_revision=1)],
    )[0]
    assert missing["status"] == "duplicate"

    not_archived = _push(
        client,
        [
            _op(
                "vehicle",
                "delete",
                vehicle["id"],
                base_revision=vehicle["server_revision"],
            )
        ],
    )[0]
    assert not_archived["status"] == "rejected"
    assert not_archived["code"] == "not_archived"

    archived = _push(
        client,
        [
            _op(
                "vehicle",
                "archive",
                vehicle["id"],
                base_revision=vehicle["server_revision"],
            )
        ],
    )[0]
    assert archived["status"] == "applied"

    stale = _push(
        client,
        [
            _op(
                "vehicle",
                "delete",
                vehicle["id"],
                base_revision=vehicle["server_revision"],
            )
        ],
    )[0]
    assert stale["status"] == "conflict"

    applied = _push(
        client,
        [
            _op(
                "vehicle",
                "delete",
                vehicle["id"],
                base_revision=archived["revision"],
            )
        ],
    )[0]
    assert applied["status"] == "applied"

    replay_delete = _push(
        client,
        [
            _op(
                "vehicle",
                "delete",
                vehicle["id"],
                base_revision=archived["revision"],
            )
        ],
    )[0]
    assert replay_delete["status"] == "duplicate"


def test_archive_is_idempotent_without_a_revision_bump(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    first = _push(
        client,
        [
            _op(
                "vehicle",
                "archive",
                vehicle["id"],
                base_revision=vehicle["server_revision"],
            )
        ],
    )[0]
    second = _push(
        client,
        [
            _op(
                "vehicle",
                "archive",
                vehicle["id"],
                base_revision=first["revision"],
            )
        ],
    )[0]
    assert first["status"] == "applied"
    assert second["status"] == "duplicate"
    assert second["revision"] == first["revision"]


def test_archive_conflict_retains_the_incoming_snapshot(client: TestClient) -> None:
    vehicle = _create_vehicle(client, name="Archive me")
    result = _push(
        client,
        [
            _op(
                "vehicle",
                "archive",
                vehicle["id"],
                payload=_vehicle_payload(name="Archive me"),
                base_revision=max(vehicle["server_revision"] - 1, 0),
            )
        ],
    )[0]
    assert result["status"] == "conflict"
    assert result["conflict"]["incoming_payload"]["name"] == "Archive me"
    assert result["conflict"]["server_deleted"] is False


def test_operation_replay_returns_the_stored_result(client: TestClient) -> None:
    operation_id = str(uuid4())
    vehicle_id = str(uuid4())
    operation = _op(
        "vehicle",
        "create",
        vehicle_id,
        payload=_vehicle_payload(),
        operation_id=operation_id,
    )
    first = _push(client, [operation])[0]
    second = _push(client, [operation])[0]
    assert first["status"] == "applied"
    assert second == first


def test_savepoint_isolation_keeps_later_operations(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    results = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                str(uuid4()),
                payload=_vehicle_payload(name="Nope"),
                base_revision=1,
            ),
            _op(
                "vehicle",
                "update",
                vehicle["id"],
                payload=_vehicle_payload(name="Still works"),
                base_revision=vehicle["server_revision"],
            ),
        ],
    )
    assert results[0]["status"] == "rejected"
    assert results[1]["status"] == "applied"


def test_batch_limit(client: TestClient) -> None:
    operations = [
        _op("vehicle", "create", str(uuid4()), payload=_vehicle_payload(name=f"Car {index}"))
        for index in range(51)
    ]
    response = client.post("/api/v1/sync/push", json={"operations": operations})
    assert response.status_code == 422


def test_owner_isolation_rejects_another_accounts_record(
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    vehicle = _create_vehicle(client)
    _new_user(make_user, act_as, "other", "other@example.com")

    result = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle["id"],
                payload=_vehicle_payload(name="Hijack"),
                base_revision=vehicle["server_revision"],
            )
        ],
    )[0]
    assert result["status"] == "rejected"
    assert result["code"] == "access_revoked"


def test_create_with_another_accounts_record_id_is_rejected_without_leaking(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    """A create id collision must not snapshot another account's record."""
    alice_vehicle = _create_vehicle(client)
    alice_fill_up = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=alice_vehicle["id"],
                payload=_fill_up_payload(notes="alice-secret"),
            )
        ],
    )[0]["record"]

    bob = _new_user(make_user, act_as, "bob-bola", "bob-bola@example.com")
    bob_vehicle = _create_vehicle(client, name="Bob car")

    result = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                alice_fill_up["id"],
                vehicle_id=bob_vehicle["id"],
                payload=_fill_up_payload(notes="bob-was-here"),
            )
        ],
    )[0]

    assert result["status"] == "rejected"
    assert result["code"] == "access_revoked"
    assert result["conflict"] is None
    assert "alice-secret" not in json.dumps(result)

    with app.state.session_factory() as session:
        stored = session.get(FillUp, UUID(alice_fill_up["id"]))
        assert stored is not None
        assert stored.notes == "alice-secret"
        assert session.scalar(select(SyncConflict).where(SyncConflict.user_id == bob.id)) is None


def test_resolve_refuses_a_conflict_targeting_another_accounts_record(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    """Even a poisoned conflict row cannot authorize a cross-account write."""
    alice_vehicle = _create_vehicle(client)
    alice_fill_ups = [
        _push(
            client,
            [
                _op(
                    "fill_up",
                    "create",
                    str(uuid4()),
                    vehicle_id=alice_vehicle["id"],
                    payload=_fill_up_payload(
                        odometer_km=1000.0 + index, notes=f"alice-secret-{index}"
                    ),
                )
            ],
        )[0]["record"]
        for index in range(2)
    ]

    bob = _new_user(make_user, act_as, "bob-poisoned", "bob-poisoned@example.com")
    bob_vehicle = _create_vehicle(client, name="Bob car")

    def add_conflict(fill_up: dict[str, Any], vehicle_id: str) -> UUID:
        conflict_id = uuid4()
        with app.state.session_factory() as session:
            session.add(
                SyncConflict(
                    id=conflict_id,
                    user_id=bob.id,
                    entity="fill_up",
                    entity_id=UUID(fill_up["id"]),
                    vehicle_id=UUID(vehicle_id),
                    action="create",
                    base_revision=None,
                    server_revision=fill_up["server_revision"],
                    server_deleted=False,
                    incoming_deleted=False,
                    server_payload=_fill_up_payload(notes="leak"),
                    incoming_payload=_fill_up_payload(notes="overwrite"),
                )
            )
            session.commit()
        return conflict_id

    # The conflict claims Bob's own vehicle: rejected because the record lives
    # under Alice's vehicle.
    mismatch = client.post(
        f"/api/v1/sync/conflicts/{add_conflict(alice_fill_ups[0], bob_vehicle['id'])}/resolve",
        json={"choice": "local"},
    )
    assert mismatch.status_code == 409

    # The conflict claims Alice's vehicle: authorization is checked against the
    # real record's vehicle, so Bob has no write access.
    forbidden = client.post(
        f"/api/v1/sync/conflicts/{add_conflict(alice_fill_ups[1], alice_vehicle['id'])}/resolve",
        json={"choice": "local"},
    )
    assert forbidden.status_code == 403

    with app.state.session_factory() as session:
        for index, fill_up in enumerate(alice_fill_ups):
            stored = session.get(FillUp, UUID(fill_up["id"]))
            assert stored is not None
            assert stored.notes == f"alice-secret-{index}"


# ---------------------------------------------------------------------------
# Conflicts and resolve
# ---------------------------------------------------------------------------


def _conflict_for(client: TestClient) -> tuple[dict[str, Any], dict[str, Any]]:
    vehicle = _create_vehicle(client)
    stale = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle["id"],
                payload=_vehicle_payload(name="From device"),
                base_revision=vehicle["server_revision"] - 1,
            )
        ],
    )[0]
    assert stale["status"] == "conflict"
    pull = _pull(client)
    conflict = next(entry for entry in pull["conflicts"] if entry["entity_id"] == vehicle["id"])
    return vehicle, conflict


def test_open_conflict_is_unique_and_updates_in_place(client: TestClient) -> None:
    vehicle, conflict = _conflict_for(client)
    updated = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle["id"],
                payload=_vehicle_payload(name="Again"),
                base_revision=max(vehicle["server_revision"] - 2, 0),
            )
        ],
    )[0]
    assert updated["conflict"]["id"] == conflict["id"]
    assert updated["conflict"]["incoming_payload"]["name"] == "Again"


def test_resolve_server_keeps_the_server_record(client: TestClient) -> None:
    vehicle, conflict = _conflict_for(client)
    response = client.post(
        f"/api/v1/sync/conflicts/{conflict['id']}/resolve",
        json={"choice": "server"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["conflict"]["resolution"] == "server"
    assert body["record"]["name"] == "Daily driver"
    assert body["deleted"] is False

    replay = client.post(
        f"/api/v1/sync/conflicts/{conflict['id']}/resolve",
        json={"choice": "server"},
    )
    assert replay.status_code == 200

    other = client.post(
        f"/api/v1/sync/conflicts/{conflict['id']}/resolve",
        json={"choice": "local"},
    )
    assert other.status_code == 409

    pull = _pull(client)
    assert pull["conflicts"] == []
    assert pull["resolved_conflicts"][0]["choice"] == "server"


def test_resolve_local_applies_the_incoming_snapshot(client: TestClient) -> None:
    vehicle, conflict = _conflict_for(client)
    response = client.post(
        f"/api/v1/sync/conflicts/{conflict['id']}/resolve",
        json={"choice": "local"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["record"]["name"] == "From device"
    assert body["revision"] > vehicle["server_revision"]

    fetched = client.get(f"/api/v1/vehicles/{vehicle['id']}").json()
    assert fetched["name"] == "From device"


def test_resolve_local_stale_guard_returns_the_current_version(
    client: TestClient,
) -> None:
    vehicle, conflict = _conflict_for(client)
    # Advance the server record past the conflict's server revision.
    client.patch(f"/api/v1/vehicles/{vehicle['id']}", json={"notes": "newer"})

    response = client.post(
        f"/api/v1/sync/conflicts/{conflict['id']}/resolve",
        json={"choice": "local"},
    )
    assert response.status_code == 409
    assert response.json()["record"]["notes"] == "newer"
    assert response.json()["revision"] > conflict["server_revision"]


def test_resolved_conflicts_purge_after_retention(app: FastAPI, client: TestClient) -> None:
    _, conflict = _conflict_for(client)
    client.post(
        f"/api/v1/sync/conflicts/{conflict['id']}/resolve",
        json={"choice": "server"},
    )

    with app.state.session_factory() as session:
        row = session.get(SyncConflict, UUID(conflict["id"]))
        assert row is not None
        row.resolved_at = datetime.now(UTC) - timedelta(days=31)
        session.commit()

    pull = _pull(client)
    assert pull["resolved_conflicts"] == []
    with app.state.session_factory() as session:
        assert session.get(SyncConflict, UUID(conflict["id"])) is None


def test_operation_receipts_purge_after_retention(app: FastAPI, client: TestClient) -> None:
    _create_vehicle(client)
    with app.state.session_factory() as session:
        for row in session.scalars(select(SyncOperation)):
            row.created_at = datetime.now(UTC) - timedelta(days=31)
        session.commit()

    _pull(client)
    with app.state.session_factory() as session:
        assert session.scalar(select(func.count()).select_from(SyncOperation)) == 0


# ---------------------------------------------------------------------------
# Quarantine
# ---------------------------------------------------------------------------


def test_out_of_order_fill_up_is_applied_and_quarantined(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    first = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(odometer_km=1500.0, filled_at="2026-12-05T10:00:00"),
            )
        ],
    )[0]["record"]
    result = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(odometer_km=1400.0, filled_at="2026-12-06T10:00:00"),
            )
        ],
    )[0]
    assert result["status"] == "quarantined"
    assert result["record"]["quarantined_at"] is not None
    assert result["record"]["quarantine_reason"]

    listed = client.get(f"/api/v1/vehicles/{vehicle['id']}/fill-ups").json()
    assert [item["id"] for item in listed["items"]] == [first["id"]]
    inclusive = client.get(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups?include_quarantined=true"
    ).json()
    assert {item["id"] for item in inclusive["items"]} == {
        first["id"],
        result["record"]["id"],
    }

    pull = _pull(client)
    change = next(change for change in pull["changes"] if change["id"] == result["record"]["id"])
    assert change["payload"]["quarantine_reason"]


def test_quarantined_fill_up_can_be_corrected_through_rest(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    first = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(odometer_km=1500.0, filled_at="2026-12-05T10:00:00"),
            )
        ],
    )[0]["record"]
    quarantined = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(odometer_km=1400.0, filled_at="2026-12-06T10:00:00"),
            )
        ],
    )[0]["record"]

    # Editing the out-of-order entry itself is allowed while quarantined.
    fixed = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups/{quarantined['id']}",
        json={"odometer_km": 1600.0},
    )
    assert fixed.status_code == 200, fixed.text
    assert fixed.json()["quarantined_at"] is None

    listed = client.get(f"/api/v1/vehicles/{vehicle['id']}/fill-ups").json()
    assert {item["id"] for item in listed["items"]} == {first["id"], quarantined["id"]}


def test_rest_fill_up_create_still_rejects_out_of_order(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json=_fill_up_payload(odometer_km=1500.0, filled_at="2026-12-05T10:00:00"),
    )
    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json=_fill_up_payload(odometer_km=1400.0, filled_at="2026-12-06T10:00:00"),
    )
    assert response.status_code == 409


def _quarantined_pair(client: TestClient) -> tuple[dict[str, Any], dict[str, Any]]:
    """Create an ordered entry plus a later entry that is out of order."""
    vehicle = _create_vehicle(client)
    first = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(odometer_km=1500.0, filled_at="2026-12-05T10:00:00"),
            )
        ],
    )[0]["record"]
    quarantined = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(odometer_km=1400.0, filled_at="2026-12-06T10:00:00"),
            )
        ],
    )[0]["record"]
    return vehicle, {**quarantined, "first_id": first["id"]}


def test_quarantined_fill_up_keeps_its_flag_after_an_unrelated_edit(
    client: TestClient,
) -> None:
    vehicle, quarantined = _quarantined_pair(client)

    response = client.patch(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups/{quarantined['id']}",
        json={"notes": "Corrected note"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["notes"] == "Corrected note"
    assert body["quarantined_at"] is not None
    assert body["quarantine_reason"] == quarantined["quarantine_reason"]

    default_list = client.get(f"/api/v1/vehicles/{vehicle['id']}/fill-ups").json()
    assert {item["id"] for item in default_list["items"]} == {quarantined["first_id"]}
    inclusive = client.get(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups?include_quarantined=true"
    ).json()
    assert {item["id"] for item in inclusive["items"]} == {
        quarantined["first_id"],
        quarantined["id"],
    }


def test_sync_update_of_a_still_out_of_order_fill_up_stays_quarantined(
    client: TestClient,
) -> None:
    vehicle, quarantined = _quarantined_pair(client)

    result = _push(
        client,
        [
            _op(
                "fill_up",
                "update",
                quarantined["id"],
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(
                    filled_at="2026-12-06T10:00:00",
                    odometer_km=1400.0,
                    notes="Still out of order",
                ),
                base_revision=quarantined["server_revision"],
            )
        ],
    )[0]
    assert result["status"] == "quarantined"
    assert result["record"]["quarantined_at"] is not None
    assert result["record"]["quarantine_reason"]
    assert result["message"] == result["record"]["quarantine_reason"]


def test_rest_discard_of_a_quarantined_fill_up_tombstones_it(client: TestClient) -> None:
    vehicle, quarantined = _quarantined_pair(client)

    response = client.delete(f"/api/v1/vehicles/{vehicle['id']}/fill-ups/{quarantined['id']}")
    assert response.status_code == 204

    inclusive = client.get(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups?include_quarantined=true"
    ).json()
    assert quarantined["id"] not in {item["id"] for item in inclusive["items"]}

    pull = _pull(client)
    tombstone = next(change for change in pull["changes"] if change["id"] == quarantined["id"])
    assert tombstone["deleted"] is True
    assert tombstone["payload"] is None


def test_sync_discard_of_a_quarantined_fill_up_is_applied(client: TestClient) -> None:
    vehicle, quarantined = _quarantined_pair(client)

    result = _push(
        client,
        [
            _op(
                "fill_up",
                "delete",
                quarantined["id"],
                vehicle_id=vehicle["id"],
                base_revision=quarantined["server_revision"],
            )
        ],
    )[0]
    assert result["status"] == "applied"
    assert result["record"] is None
    assert result["revision"] is not None

    inclusive = client.get(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups?include_quarantined=true"
    ).json()
    assert quarantined["id"] not in {item["id"] for item in inclusive["items"]}


# ---------------------------------------------------------------------------
# Access
# ---------------------------------------------------------------------------


def test_vehicle_delete_bumps_owner_and_member_access_versions(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    owner = make_user(subject="owner", email="owner@example.com")
    act_as(owner)
    vehicle = _create_vehicle(client)

    member = make_user(subject="member", email="member@example.com")
    with app.state.session_factory() as session:
        session.add(VehicleMember(vehicle_id=UUID(vehicle["id"]), user_id=member.id, role="editor"))
        session.commit()

    client.post(f"/api/v1/vehicles/{vehicle['id']}/archive")
    assert client.delete(f"/api/v1/vehicles/{vehicle['id']}").status_code == 204

    with app.state.session_factory() as session:
        fresh_owner = session.get(User, owner.id)
        fresh_member = session.get(User, member.id)
    assert fresh_owner is not None and fresh_owner.access_version == 1
    assert fresh_member is not None and fresh_member.access_version == 1


def test_viewer_can_read_but_cannot_write(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    owner = make_user(subject="owner", email="owner@example.com")
    act_as(owner)
    vehicle = _create_vehicle(client)
    vehicle_id = vehicle["id"]
    fill_up = client.post(f"/api/v1/vehicles/{vehicle_id}/fill-ups", json=_fill_up_payload()).json()
    maintenance = client.post(
        f"/api/v1/vehicles/{vehicle_id}/maintenance", json=_maintenance_payload()
    ).json()
    reminder = client.post(
        f"/api/v1/vehicles/{vehicle_id}/maintenance-reminders",
        json=_reminder_payload(),
    ).json()

    viewer = make_user(subject="viewer", email="viewer@example.com")
    _add_member(app, vehicle_id, viewer, "viewer")
    act_as(viewer)

    assert client.get(f"/api/v1/vehicles/{vehicle_id}").status_code == 200
    assert client.get(f"/api/v1/vehicles/{vehicle_id}/fill-ups").status_code == 200
    pull = _pull(client)
    assert pull["scope"] == [vehicle_id]

    assert client.patch(f"/api/v1/vehicles/{vehicle_id}", json={"name": "Nope"}).status_code == 403
    assert (
        client.post(f"/api/v1/vehicles/{vehicle_id}/fill-ups", json=_fill_up_payload()).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/vehicles/{vehicle_id}/fill-ups/{fill_up['id']}",
            json={"notes": "Nope"},
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/v1/vehicles/{vehicle_id}/fill-ups/{fill_up['id']}").status_code == 403
    )
    assert (
        client.post(
            f"/api/v1/vehicles/{vehicle_id}/maintenance", json=_maintenance_payload()
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/vehicles/{vehicle_id}/maintenance/{maintenance['id']}",
            json={"notes": "Nope"},
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/v1/vehicles/{vehicle_id}/maintenance/{maintenance['id']}").status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/vehicles/{vehicle_id}/maintenance-reminders",
            json=_reminder_payload(),
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/vehicles/{vehicle_id}/maintenance-reminders/{reminder['id']}",
            json={"interval_days": 30},
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/v1/vehicles/{vehicle_id}/maintenance-reminders/{reminder['id']}"
        ).status_code
        == 403
    )
    assert client.post(f"/api/v1/vehicles/{vehicle_id}/archive").status_code == 403
    assert client.post(f"/api/v1/vehicles/{vehicle_id}/restore").status_code == 403
    assert client.delete(f"/api/v1/vehicles/{vehicle_id}").status_code == 403

    update = _push(
        client,
        [
            _op(
                "fill_up",
                "update",
                fill_up["id"],
                vehicle_id=vehicle_id,
                payload=_fill_up_payload(notes="Nope"),
                base_revision=fill_up["server_revision"],
            )
        ],
    )[0]
    assert update["status"] == "rejected"
    assert update["code"] == "access_revoked"

    deletion = _push(
        client,
        [
            _op(
                "fill_up",
                "delete",
                fill_up["id"],
                vehicle_id=vehicle_id,
                base_revision=fill_up["server_revision"],
            )
        ],
    )[0]
    assert deletion["status"] == "rejected"
    assert deletion["code"] == "access_revoked"

    # Conflict review is a write, so viewers cannot resolve one.
    conflict_id = uuid4()
    with app.state.session_factory() as session:
        session.add(
            SyncConflict(
                id=conflict_id,
                user_id=viewer.id,
                entity="fill_up",
                entity_id=UUID(fill_up["id"]),
                vehicle_id=UUID(vehicle_id),
                action="update",
                base_revision=0,
                server_revision=fill_up["server_revision"],
                server_deleted=False,
                incoming_deleted=False,
                server_payload=None,
                incoming_payload=None,
            )
        )
        session.commit()
    resolution = client.post(
        f"/api/v1/sync/conflicts/{conflict_id}/resolve",
        json={"choice": "server"},
    )
    assert resolution.status_code == 403


def test_editor_can_write_but_cannot_delete_the_vehicle(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    owner = make_user(subject="owner", email="owner@example.com")
    act_as(owner)
    vehicle = _create_vehicle(client)
    vehicle_id = vehicle["id"]
    fill_up = client.post(f"/api/v1/vehicles/{vehicle_id}/fill-ups", json=_fill_up_payload()).json()

    editor = make_user(subject="editor", email="editor@example.com")
    _add_member(app, vehicle_id, editor, "editor")
    act_as(editor)

    assert (
        client.patch(f"/api/v1/vehicles/{vehicle_id}", json={"notes": "Shared"}).status_code == 200
    )
    assert (
        client.patch(
            f"/api/v1/vehicles/{vehicle_id}/fill-ups/{fill_up['id']}",
            json={"notes": "Shared"},
        ).status_code
        == 200
    )
    assert client.post(f"/api/v1/vehicles/{vehicle_id}/archive").status_code == 200
    assert client.post(f"/api/v1/vehicles/{vehicle_id}/restore").status_code == 200
    assert client.delete(f"/api/v1/vehicles/{vehicle_id}").status_code == 403

    current = client.get(f"/api/v1/vehicles/{vehicle_id}").json()
    applied = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle_id,
                payload=_vehicle_payload(notes="Via sync"),
                base_revision=current["server_revision"],
            )
        ],
    )[0]
    assert applied["status"] == "applied"

    stale = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle_id,
                payload=_vehicle_payload(notes="Stale"),
                base_revision=applied["revision"] - 1,
            )
        ],
    )[0]
    assert stale["status"] == "conflict"
    resolution = client.post(
        f"/api/v1/sync/conflicts/{stale['conflict']['id']}/resolve",
        json={"choice": "server"},
    )
    assert resolution.status_code == 200, resolution.text
    assert resolution.json()["record"]["notes"] == "Via sync"


def test_membership_changes_bump_access_versions_and_reset_scope(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    owner = make_user(subject="owner", email="owner@example.com")
    act_as(owner)
    vehicle = _create_vehicle(client)
    member = make_user(subject="member", email="member@example.com")
    _add_member(app, vehicle["id"], member, "viewer")

    with app.state.session_factory() as session:
        vehicle_row = session.get(Vehicle, UUID(vehicle["id"]))
        assert vehicle_row is not None
        bump_vehicle_access_versions(session, vehicle_row)
        session.commit()

    with app.state.session_factory() as session:
        fresh_owner = session.get(User, owner.id)
        fresh_member = session.get(User, member.id)
    assert fresh_owner is not None and fresh_owner.access_version == 1
    assert fresh_member is not None and fresh_member.access_version == 1

    act_as(member)
    assert _pull(client, access_version=0)["reset_required"] is True
    in_scope = _pull(client, access_version=1)
    assert in_scope["reset_required"] is False
    assert in_scope["scope"] == [vehicle["id"]]

    # Removing the member is a scope change for that user. The vehicle helper
    # no longer sees them, so the future sharing seam bumps them directly.
    with app.state.session_factory() as session:
        member_row = session.get(VehicleMember, (UUID(vehicle["id"]), member.id))
        assert member_row is not None
        session.delete(member_row)
        bump_user_access_versions(session, {member.id})
        session.commit()

    reset = _pull(client, access_version=1)
    assert reset["reset_required"] is True
    assert reset["scope"] == []


def test_rest_delete_requires_archive_and_is_not_repeatable(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    vehicle_id = vehicle["id"]

    assert client.delete(f"/api/v1/vehicles/{vehicle_id}").status_code == 409
    client.post(f"/api/v1/vehicles/{vehicle_id}/archive")
    assert client.delete(f"/api/v1/vehicles/{vehicle_id}").status_code == 204
    assert client.delete(f"/api/v1/vehicles/{vehicle_id}").status_code == 404
    assert client.get(f"/api/v1/vehicles/{vehicle_id}").status_code == 404
    assert client.get("/api/v1/vehicles?status=all").json()["items"] == []


def test_revisions_remain_unique_after_rest_and_sync_writes(
    app: FastAPI, client: TestClient
) -> None:
    vehicle = _create_vehicle(client)
    first = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/fill-ups",
        json=_fill_up_payload(),
    ).json()
    second = _push(
        client,
        [
            _op(
                "fill_up",
                "create",
                str(uuid4()),
                vehicle_id=vehicle["id"],
                payload=_fill_up_payload(odometer_km=1300.0, filled_at="2026-12-02T10:00:00"),
            )
        ],
    )[0]["record"]

    with app.state.session_factory() as session:
        revisions = list(session.scalars(select(FillUp.revision)))
    assert first["server_revision"] in revisions
    assert second["server_revision"] in revisions
    assert len(revisions) == len(set(revisions))


def test_local_archive_resolution_keeps_the_archive(client: TestClient) -> None:
    vehicle = _create_vehicle(client)
    conflict = _push(
        client,
        [
            _op(
                "vehicle",
                "archive",
                vehicle["id"],
                payload=_vehicle_payload(),
                base_revision=vehicle["server_revision"] - 1,
            )
        ],
    )[0]
    assert conflict["status"] == "conflict"

    resolved = client.post(
        f"/api/v1/sync/conflicts/{conflict['conflict']['id']}/resolve",
        json={"choice": "local"},
    )
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["record"]["archived_at"] is not None
    fetched = client.get(f"/api/v1/vehicles/{vehicle['id']}").json()
    assert fetched["archived_at"] is not None


def test_local_archive_resolution_without_a_payload_keeps_the_archive(
    client: TestClient,
) -> None:
    vehicle = _create_vehicle(client)
    conflict = _push(
        client,
        [
            _op(
                "vehicle",
                "archive",
                vehicle["id"],
                base_revision=vehicle["server_revision"] - 1,
            )
        ],
    )[0]
    assert conflict["status"] == "conflict"

    resolved = client.post(
        f"/api/v1/sync/conflicts/{conflict['conflict']['id']}/resolve",
        json={"choice": "local"},
    )
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["record"]["archived_at"] is not None


def test_editor_cannot_resurrect_an_owner_deleted_vehicle(
    app: FastAPI,
    client: TestClient,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> None:
    alice = make_user(subject="alice-delete", email="alice-delete@example.com")
    act_as(alice)
    vehicle = _create_vehicle(client)
    bob = _new_user(make_user, act_as, "bob-editor", "bob-editor@example.com")
    _add_member(app, vehicle["id"], bob, "editor")

    act_as(alice)
    archived = _push(
        client,
        [
            _op(
                "vehicle",
                "archive",
                vehicle["id"],
                payload=_vehicle_payload(),
                base_revision=vehicle["server_revision"],
            )
        ],
    )[0]["record"]
    deleted = _push(
        client,
        [
            _op(
                "vehicle",
                "delete",
                vehicle["id"],
                base_revision=archived["server_revision"],
            )
        ],
    )[0]
    assert deleted["status"] == "applied"

    act_as(bob)
    conflict = _push(
        client,
        [
            _op(
                "vehicle",
                "update",
                vehicle["id"],
                payload=_vehicle_payload(name="Bob restored"),
                base_revision=0,
            )
        ],
    )[0]
    assert conflict["status"] == "conflict"

    response = client.post(
        f"/api/v1/sync/conflicts/{conflict['conflict']['id']}/resolve",
        json={"choice": "local"},
    )
    assert response.status_code == 403


def test_push_rejects_an_oversized_declared_body(client: TestClient) -> None:
    response = client.post(
        "/api/v1/sync/push",
        content=b"x" * (PUSH_MAX_BYTES + 1),
        headers={"content-type": "application/json"},
    )
    assert response.status_code == 413


def test_push_rejects_an_oversized_chunked_body(client: TestClient) -> None:
    def chunks():
        yield b"x" * 600_000
        yield b"x" * 600_000

    response = client.post(
        "/api/v1/sync/push",
        content=chunks(),
        headers={"content-type": "application/json"},
    )
    assert response.status_code == 413
