"""Pydantic request and response schemas for the API."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from datetime import date as date_type
from enum import StrEnum
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_serializer,
    field_validator,
    model_validator,
)

MIN_VEHICLE_YEAR = 1886


def _future_date_limit() -> date_type:
    """Allow a day of slack so a client timezone ahead of UTC is not rejected."""
    return (datetime.now(UTC) + timedelta(days=1)).date()


def _future_datetime_limit() -> datetime:
    """Allow any client timezone offset (up to UTC+14)."""
    return datetime.now(UTC).replace(tzinfo=None) + timedelta(hours=14)


def max_vehicle_year() -> int:
    """Return the latest acceptable model year (current year plus one)."""
    return datetime.now(UTC).year + 1


class VehicleStatusFilter(StrEnum):
    """Archive-state filter for the vehicle list."""

    active = "active"
    archived = "archived"
    all = "all"


class VehicleBase(BaseModel):
    """Fields shared by vehicle requests and responses."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=80)
    make: str = Field(min_length=1, max_length=80)
    model: str = Field(min_length=1, max_length=80)
    year: int = Field(ge=MIN_VEHICLE_YEAR)
    license_plate: str | None = Field(default=None, max_length=32)
    starting_odometer_km: float | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("year")
    @classmethod
    def _year_not_in_future(cls, value: int) -> int:
        maximum = max_vehicle_year()
        if value > maximum:
            raise ValueError(f"year must be between {MIN_VEHICLE_YEAR} and {maximum}")
        return value

    @field_validator("license_plate", "notes")
    @classmethod
    def _blank_strings_to_none(cls, value: str | None) -> str | None:
        return value or None


class VehicleCreate(VehicleBase):
    """Request body for creating a vehicle."""

    id: UUID | None = Field(default=None)


class VehicleUpdate(BaseModel):
    """Request body for a partial vehicle update."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=80)
    make: str | None = Field(default=None, min_length=1, max_length=80)
    model: str | None = Field(default=None, min_length=1, max_length=80)
    year: int | None = Field(default=None, ge=MIN_VEHICLE_YEAR)
    license_plate: str | None = Field(default=None, max_length=32)
    starting_odometer_km: float | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("year")
    @classmethod
    def _year_not_in_future(cls, value: int | None) -> int | None:
        if value is None:
            return None
        maximum = max_vehicle_year()
        if value > maximum:
            raise ValueError(f"year must be between {MIN_VEHICLE_YEAR} and {maximum}")
        return value

    @field_validator("license_plate", "notes")
    @classmethod
    def _blank_strings_to_none(cls, value: str | None) -> str | None:
        return value or None

    @model_validator(mode="after")
    def _required_fields_cannot_be_null(self) -> VehicleUpdate:
        for field in ("name", "make", "model", "year"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class VehicleRead(VehicleBase):
    """Vehicle representation returned by the API."""

    model_config = ConfigDict(extra="forbid", from_attributes=True, str_strip_whitespace=True)

    id: UUID
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @field_serializer("archived_at", "created_at", "updated_at")
    def _serialize_utc(self, value: datetime | None) -> str | None:
        """Serialize timestamps as RFC 3339 UTC strings, even from SQLite."""
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.isoformat()


class VehicleList(BaseModel):
    """Envelope for a vehicle list response."""

    items: list[VehicleRead]


class FillUpBase(BaseModel):
    """Fields shared by fill-up requests and responses."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    filled_at: datetime
    odometer_km: float = Field(ge=0)
    volume_l: float = Field(gt=0)
    price_per_liter: float = Field(gt=0)
    is_partial: bool = False
    station: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("filled_at")
    @classmethod
    def _filled_at_not_in_future(cls, value: datetime) -> datetime:
        if value > _future_datetime_limit():
            raise ValueError("filled_at cannot be in the future")
        return value

    @field_validator("station", "notes")
    @classmethod
    def _blank_strings_to_none(cls, value: str | None) -> str | None:
        return value or None


class FillUpCreate(FillUpBase):
    """Request body for creating a fill-up."""

    id: UUID | None = Field(default=None)


class FillUpUpdate(BaseModel):
    """Request body for a partial fill-up update."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    filled_at: datetime | None = None
    odometer_km: float | None = Field(default=None, ge=0)
    volume_l: float | None = Field(default=None, gt=0)
    price_per_liter: float | None = Field(default=None, gt=0)
    is_partial: bool | None = None
    station: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("filled_at")
    @classmethod
    def _filled_at_not_in_future(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        if value > _future_datetime_limit():
            raise ValueError("filled_at cannot be in the future")
        return value

    @field_validator("station", "notes")
    @classmethod
    def _blank_strings_to_none(cls, value: str | None) -> str | None:
        return value or None

    @model_validator(mode="after")
    def _required_fields_cannot_be_null(self) -> FillUpUpdate:
        for field in ("filled_at", "odometer_km", "volume_l", "price_per_liter"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class FillUpRead(FillUpBase):
    """Fill-up representation returned by the API."""

    model_config = ConfigDict(extra="forbid", from_attributes=True, str_strip_whitespace=True)

    id: UUID
    vehicle_id: UUID
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def _serialize_utc(self, value: datetime) -> str:
        """Serialize timestamps as RFC 3339 UTC strings, even from SQLite."""
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.isoformat()


class FillUpList(BaseModel):
    """Envelope for a fill-up list response."""

    items: list[FillUpRead]


class CurrentUser(BaseModel):
    """The signed-in account returned by ``GET /api/v1/me``."""

    model_config = ConfigDict(extra="forbid", from_attributes=True)

    id: UUID
    email: str
    display_name: str | None


def _clean_service_types(values: list[str]) -> list[str]:
    """Trim and deduplicate service types, rejecting blanks and long values."""
    cleaned: list[str] = []
    for value in values:
        text = value.strip()
        if not text:
            raise ValueError("service_types cannot contain blank values")
        if len(text) > 80:
            raise ValueError("service_types entries must be 80 characters or fewer")
        if text not in cleaned:
            cleaned.append(text)
    return cleaned


class MaintenanceRecordBase(BaseModel):
    """Fields shared by maintenance record requests and responses."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    service_type: str = Field(min_length=1, max_length=80)
    performed_at: date_type
    odometer_km: float = Field(ge=0)
    cost: float | None = Field(default=None, ge=0)
    vendor: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("performed_at")
    @classmethod
    def _performed_at_not_in_future(cls, value: date_type) -> date_type:
        if value > _future_date_limit():
            raise ValueError("performed_at cannot be in the future")
        return value

    @field_validator("vendor", "notes")
    @classmethod
    def _blank_strings_to_none(cls, value: str | None) -> str | None:
        return value or None


class MaintenanceItemInput(BaseModel):
    """A line item in a maintenance record."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=120)
    cost: float = Field(ge=0)


class MaintenanceItemRead(MaintenanceItemInput):
    """A line item returned by the API."""

    model_config = ConfigDict(extra="forbid", from_attributes=True)

    id: UUID


class MaintenanceRecordCreate(MaintenanceRecordBase):
    """Request body for creating a maintenance record."""

    id: UUID | None = Field(default=None)
    items: list[MaintenanceItemInput] = Field(default_factory=list)
    service_types: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("service_types")
    @classmethod
    def _clean_types(cls, value: list[str]) -> list[str]:
        return _clean_service_types(value)

    @model_validator(mode="after")
    def _include_primary_service(self) -> MaintenanceRecordCreate:
        self.service_types = [
            self.service_type,
            *(value for value in self.service_types if value != self.service_type),
        ]
        return self


class MaintenanceRecordUpdate(BaseModel):
    """Request body for a partial maintenance update."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    service_type: str | None = Field(default=None, min_length=1, max_length=80)
    performed_at: date_type | None = None
    odometer_km: float | None = Field(default=None, ge=0)
    cost: float | None = Field(default=None, ge=0)
    vendor: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=2000)
    items: list[MaintenanceItemInput] | None = None
    service_types: list[str] | None = Field(default=None, max_length=20)

    @field_validator("service_types")
    @classmethod
    def _clean_types(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        return _clean_service_types(value)

    @field_validator("performed_at")
    @classmethod
    def _performed_at_not_in_future(cls, value: date_type | None) -> date_type | None:
        if value is None:
            return None
        if value > _future_date_limit():
            raise ValueError("performed_at cannot be in the future")
        return value

    @field_validator("vendor", "notes")
    @classmethod
    def _blank_strings_to_none(cls, value: str | None) -> str | None:
        return value or None

    @model_validator(mode="after")
    def _required_fields_cannot_be_null(self) -> MaintenanceRecordUpdate:
        for field in ("service_type", "performed_at", "odometer_km", "service_types"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        if "service_types" in self.model_fields_set and not self.service_types:
            raise ValueError("service_types cannot be empty")
        return self


class MaintenanceRecordRead(MaintenanceRecordBase):
    """Maintenance record representation returned by the API."""

    model_config = ConfigDict(extra="forbid", from_attributes=True, str_strip_whitespace=True)

    id: UUID
    vehicle_id: UUID
    items: list[MaintenanceItemRead]
    service_types: list[str]
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def _serialize_utc(self, value: datetime) -> str:
        """Serialize timestamps as RFC 3339 UTC strings, even from SQLite."""
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.isoformat()


class MaintenanceRecordList(BaseModel):
    """Envelope for a maintenance list response."""

    items: list[MaintenanceRecordRead]


class MaintenanceReminderBase(BaseModel):
    """Fields shared by maintenance reminder requests and responses."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    service_type: str = Field(min_length=1, max_length=80)
    interval_days: int | None = Field(default=None, gt=0)
    interval_km: float | None = Field(default=None, gt=0)
    due_on: date_type | None = None
    baseline_at: date_type | None = None
    baseline_odometer_km: float | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def _needs_a_trigger(self) -> MaintenanceReminderBase:
        if self.interval_days is None and self.interval_km is None and self.due_on is None:
            raise ValueError("Set a due date, an interval, or both")
        return self


class MaintenanceReminderCreate(MaintenanceReminderBase):
    """Request body for creating a maintenance reminder."""

    id: UUID | None = Field(default=None)


class MaintenanceReminderUpdate(BaseModel):
    """Request body for a partial maintenance reminder update."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    service_type: str | None = Field(default=None, min_length=1, max_length=80)
    interval_days: int | None = Field(default=None, gt=0)
    interval_km: float | None = Field(default=None, gt=0)
    due_on: date_type | None = None
    baseline_at: date_type | None = None
    baseline_odometer_km: float | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def _required_fields_cannot_be_null(self) -> MaintenanceReminderUpdate:
        for field in ("service_type", "baseline_at"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class MaintenanceReminderRead(BaseModel):
    """Maintenance reminder representation returned by the API."""

    model_config = ConfigDict(extra="forbid", from_attributes=True)

    id: UUID
    vehicle_id: UUID
    service_type: str
    interval_days: int | None
    interval_km: float | None
    due_on: date_type | None
    baseline_at: date_type
    baseline_odometer_km: float | None
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def _serialize_utc(self, value: datetime) -> str:
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.isoformat()


class MaintenanceReminderList(BaseModel):
    """Envelope for a maintenance reminder list response."""

    items: list[MaintenanceReminderRead]
