"""Property-based tests for request validation (Hypothesis)."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from pydantic import ValidationError

from app.schemas import (
    FillUpCreate,
    MaintenanceRecordCreate,
    MaintenanceReminderCreate,
    VehicleCreate,
    VehicleUpdate,
    max_vehicle_year,
)

PROPERTY = settings(max_examples=60, deadline=None)


@given(st.integers(min_value=1886, max_value=max_vehicle_year()))
@PROPERTY
def test_vehicle_years_inside_the_range_are_accepted(year: int) -> None:
    vehicle = VehicleCreate(name="Car", make="Make", model="Model", year=year)
    assert vehicle.year == year


@given(
    st.integers(min_value=-10_000, max_value=10_000).filter(
        lambda year: year < 1886 or year > max_vehicle_year()
    )
)
@PROPERTY
def test_vehicle_years_outside_the_range_are_rejected(year: int) -> None:
    with pytest.raises(ValidationError):
        VehicleCreate(name="Car", make="Make", model="Model", year=year)


@given(st.integers(min_value=1, max_value=3650))
@PROPERTY
def test_past_fill_ups_are_accepted(days_ago: int) -> None:
    filled_at = datetime.now(UTC).replace(tzinfo=None) - timedelta(days=days_ago, seconds=1)
    fill_up = FillUpCreate(filled_at=filled_at, odometer_km=1000, volume_l=40, price_per_liter=1.5)
    assert fill_up.filled_at == filled_at


@given(st.integers(min_value=1, max_value=3650))
@PROPERTY
def test_future_fill_ups_are_rejected(days_ahead: int) -> None:
    filled_at = datetime.now(UTC).replace(tzinfo=None) + timedelta(days=days_ahead)
    with pytest.raises(ValidationError):
        FillUpCreate(filled_at=filled_at, odometer_km=1000, volume_l=40, price_per_liter=1.5)


@given(st.floats(min_value=-1e6, max_value=1e6, allow_nan=False, allow_infinity=False))
@PROPERTY
def test_fill_up_volume_is_positive(value: float) -> None:
    payload = {
        "filled_at": (datetime.now(UTC).replace(tzinfo=None) - timedelta(days=1)),
        "odometer_km": 1000,
        "volume_l": value,
        "price_per_liter": 1.5,
    }
    if value > 0:
        assert FillUpCreate(**payload).volume_l == value
    else:
        with pytest.raises(ValidationError):
            FillUpCreate(**payload)


@given(
    st.integers(min_value=2, max_value=3650),
    st.floats(min_value=0, max_value=1e6, allow_nan=False, allow_infinity=False),
)
@PROPERTY
def test_maintenance_future_dates_are_rejected(days_ahead: int, cost: float) -> None:
    performed_at = (datetime.now(UTC) + timedelta(days=days_ahead)).date()
    with pytest.raises(ValidationError):
        MaintenanceRecordCreate(
            service_type="oil_change",
            performed_at=performed_at,
            odometer_km=1000,
            cost=cost,
        )

    past = (datetime.now(UTC) - timedelta(days=days_ahead)).date()
    model = MaintenanceRecordCreate(
        service_type="oil_change", performed_at=past, odometer_km=1000, cost=cost
    )
    assert model.cost == cost


@given(st.floats(min_value=-1e6, max_value=0, allow_nan=False, allow_infinity=False))
@PROPERTY
def test_maintenance_cost_sign_is_respected(cost: float) -> None:
    payload = {
        "service_type": "oil_change",
        "performed_at": (datetime.now(UTC) - timedelta(days=1)).date(),
        "odometer_km": 1000,
        "cost": cost,
    }
    if cost < 0:
        with pytest.raises(ValidationError):
            MaintenanceRecordCreate(**payload)
    else:
        assert MaintenanceRecordCreate(**payload).cost == cost


@given(
    st.one_of(st.none(), st.integers(min_value=1, max_value=1000)),
    st.one_of(
        st.none(),
        st.floats(
            min_value=0.5,
            max_value=500_000,
            allow_nan=False,
            allow_infinity=False,
        ),
    ),
    st.one_of(st.none(), st.dates(min_value=date(2000, 1, 1), max_value=date(2100, 1, 1))),
)
@PROPERTY
def test_reminders_require_at_least_one_trigger(
    interval_days: int | None,
    interval_km: float | None,
    due_on: date | None,
) -> None:
    payload = {
        "service_type": "oil_change",
        "interval_days": interval_days,
        "interval_km": interval_km,
        "due_on": due_on,
    }
    if interval_days is not None or interval_km is not None or due_on is not None:
        reminder = MaintenanceReminderCreate(**payload)
        assert (
            reminder.interval_days is not None
            or reminder.interval_km is not None
            or reminder.due_on is not None
        )
    else:
        with pytest.raises(ValidationError):
            MaintenanceReminderCreate(**payload)


@given(st.sampled_from(["", " ", "  ", "\t"]))
@PROPERTY
def test_blank_optional_strings_become_none(blank: str) -> None:
    vehicle = VehicleCreate(
        name="Car",
        make="Make",
        model="Model",
        year=2020,
        license_plate=blank,
        notes=blank,
    )
    assert vehicle.license_plate is None
    assert vehicle.notes is None


@given(st.sampled_from(["name", "make", "model", "year"]))
@PROPERTY
def test_updates_cannot_null_required_fields(field: str) -> None:
    with pytest.raises(ValidationError):
        VehicleUpdate(**{field: None})


@given(st.integers(min_value=0, max_value=1))
@PROPERTY
def test_maintenance_today_and_tomorrow_are_allowed(offset_days: int) -> None:
    """Clients ahead of UTC can legitimately log a date one day ahead."""
    performed_at = (datetime.now(UTC) + timedelta(days=offset_days)).date()
    record = MaintenanceRecordCreate(
        service_type="oil_change",
        performed_at=performed_at,
        odometer_km=1000,
        cost=0,
    )
    assert record.performed_at == performed_at
