"""Property-based API tests (Hypothesis): ordering, idempotency, defaults."""

from __future__ import annotations

from datetime import datetime, timedelta

from fastapi.testclient import TestClient
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

PROPERTY = settings(
    max_examples=12,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)

word = st.text(
    alphabet=st.characters(whitelist_categories=("Ll", "Lu", "Nd")),
    min_size=1,
    max_size=15,
)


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


def _fill_up(client: TestClient, vehicle_id: str, filled_at: datetime, odometer_km: float):
    return client.post(
        f"/api/v1/vehicles/{vehicle_id}/fill-ups",
        json={
            "filled_at": filled_at.strftime("%Y-%m-%dT%H:%M:%S"),
            "odometer_km": odometer_km,
            "volume_l": 40,
            "price_per_liter": 1.5,
        },
    )


@st.composite
def increasing_fill_ups(draw):
    """A chronological sequence with strictly increasing odometers."""
    count = draw(st.integers(min_value=1, max_value=5))
    days = draw(
        st.lists(
            st.integers(min_value=1, max_value=3000),
            min_size=count,
            max_size=count,
            unique=True,
        )
    )
    days.sort(reverse=True)  # oldest first
    distances = draw(
        st.lists(
            st.integers(min_value=1, max_value=500),
            min_size=count,
            max_size=count,
        )
    )
    now = datetime.now()
    odometer = 0.0
    rows: list[tuple[datetime, float]] = []
    for day, distance in zip(days, distances, strict=True):
        odometer += distance
        rows.append((now - timedelta(days=day), odometer))
    return rows


@given(increasing_fill_ups(), st.floats(min_value=0.1, max_value=1000, allow_nan=False))
@PROPERTY
def test_appending_a_higher_odometer_succeeds(
    client: TestClient, sequence: list[tuple[datetime, float]], delta: float
) -> None:
    vehicle = _vehicle(client)
    for filled_at, odometer in sequence:
        assert _fill_up(client, vehicle["id"], filled_at, odometer).status_code == 201

    last_at, last_odometer = sequence[-1]
    response = _fill_up(
        client, vehicle["id"], last_at + timedelta(seconds=1), last_odometer + delta
    )
    assert response.status_code == 201, response.text


@given(increasing_fill_ups(), st.floats(min_value=0, max_value=1000, allow_nan=False))
@PROPERTY
def test_appending_a_lower_or_equal_odometer_fails(
    client: TestClient, sequence: list[tuple[datetime, float]], delta: float
) -> None:
    vehicle = _vehicle(client)
    for filled_at, odometer in sequence:
        assert _fill_up(client, vehicle["id"], filled_at, odometer).status_code == 201

    last_at, last_odometer = sequence[-1]
    lower = max(0.0, last_odometer - delta)
    response = _fill_up(client, vehicle["id"], last_at + timedelta(seconds=1), lower)
    assert response.status_code == 409, response.text


@given(increasing_fill_ups())
@PROPERTY
def test_replaying_an_identical_fill_up_is_rejected(
    client: TestClient, sequence: list[tuple[datetime, float]]
) -> None:
    vehicle = _vehicle(client)
    for filled_at, odometer in sequence:
        assert _fill_up(client, vehicle["id"], filled_at, odometer).status_code == 201

    last_at, last_odometer = sequence[-1]
    response = _fill_up(client, vehicle["id"], last_at, last_odometer)
    assert response.status_code == 409, response.text


@given(st.uuids().map(str), word)
@PROPERTY
def test_vehicle_creation_is_idempotent_with_a_client_id(
    client: TestClient, vehicle_id: str, name: str
) -> None:
    payload = {
        "id": vehicle_id,
        "name": name,
        "make": "Make",
        "model": "Model",
        "year": 2020,
    }
    first = client.post("/api/v1/vehicles", json=payload)
    second = client.post("/api/v1/vehicles", json=payload)

    assert first.status_code == 201
    assert second.status_code == 201
    assert first.json()["id"] == vehicle_id
    assert second.json()["id"] == vehicle_id

    listing = client.get("/api/v1/vehicles?status=all").json()["items"]
    assert sum(1 for item in listing if item["id"] == vehicle_id) == 1


@given(
    st.one_of(
        st.none(),
        st.floats(
            min_value=0,
            max_value=500_000,
            allow_nan=False,
            allow_infinity=False,
        ),
    )
)
@PROPERTY
def test_reminder_baseline_defaults_follow_the_vehicle(
    client: TestClient, starting_odometer: float | None
) -> None:
    vehicle = _vehicle(client, starting_odometer_km=starting_odometer)
    response = client.post(
        f"/api/v1/vehicles/{vehicle['id']}/maintenance-reminders",
        json={"service_type": "oil_change", "interval_days": 180},
    )
    assert response.status_code == 201, response.text
    body = response.json()

    assert body["baseline_at"] == vehicle["created_at"][:10]
    assert body["baseline_odometer_km"] == starting_odometer
