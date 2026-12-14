"""Web Push subscriptions, optional SMTP delivery, and the digest scheduler."""

from __future__ import annotations

import asyncio
import json
import logging
import smtplib
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from email.message import EmailMessage
from typing import Annotated, Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response, status
from pywebpush import WebPushException, webpush
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.access import accessible_vehicles_query
from app.auth import get_current_user
from app.config import Settings, get_settings
from app.db import get_session
from app.models import (
    FillUp,
    MaintenanceRecord,
    MaintenanceReminder,
    PushSubscription,
    User,
    Vehicle,
    utcnow,
)
from app.schemas import (
    NotificationSettingsRead,
    NotificationSettingsUpdate,
    NotificationTestResult,
    PushSubscriptionCreate,
    PushSubscriptionDelete,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/notifications", tags=["notifications"])

SessionDependency = Annotated[Session, Depends(get_session)]
UserDependency = Annotated[User, Depends(get_current_user)]
SettingsDependency = Annotated[Settings, Depends(get_settings)]

DUE_SOON_DAYS = 14
DUE_SOON_KM = 500
NOTIFICATION_INTERVAL_SECONDS = 300


@dataclass(frozen=True)
class ReminderNotice:
    """One derived reminder row used to build a digest."""

    vehicle: str
    service: str
    status: str
    days_remaining: int | None
    km_remaining: float | None


def _service_label(value: str) -> str:
    return value.replace("_", " ").strip().title() or value


def _zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("UTC")


def _current_odometer(
    vehicle: Vehicle,
    fill_ups: list[FillUp],
    records: list[MaintenanceRecord],
) -> float | None:
    values = [vehicle.starting_odometer_km]
    values.extend(fill_up.odometer_km for fill_up in fill_ups)
    values.extend(record.odometer_km for record in records)
    known = [value for value in values if value is not None]
    return max(known) if known else None


def _reminder_notices(
    session: Session,
    user: User,
    today: date,
    zone: ZoneInfo,
) -> list[ReminderNotice]:
    """Derive the user's current reminder rows (ADR 0013)."""
    notices: list[ReminderNotice] = []
    vehicles = session.scalars(
        accessible_vehicles_query(user).where(Vehicle.archived_at.is_(None))
    ).all()
    for vehicle in vehicles:
        reminders = session.scalars(
            select(MaintenanceReminder).where(
                MaintenanceReminder.vehicle_id == vehicle.id,
                MaintenanceReminder.deleted_at.is_(None),
            )
        ).all()
        if not reminders:
            continue
        records = session.scalars(
            select(MaintenanceRecord).where(
                MaintenanceRecord.vehicle_id == vehicle.id,
                MaintenanceRecord.deleted_at.is_(None),
            )
        ).all()
        fill_ups = session.scalars(
            select(FillUp).where(
                FillUp.vehicle_id == vehicle.id,
                FillUp.deleted_at.is_(None),
                FillUp.quarantined_at.is_(None),
            )
        ).all()
        current = _current_odometer(vehicle, list(fill_ups), list(records))

        for reminder in reminders:
            matching = [
                record for record in records if reminder.service_type in record.service_types
            ]
            last = (
                max(matching, key=lambda record: (record.performed_at, record.odometer_km))
                if matching
                else None
            )

            days_remaining: int | None
            km_remaining: float | None
            if reminder.due_on is not None:
                created = reminder.created_at.astimezone(zone).date()
                if any(record.performed_at >= created for record in matching):
                    continue
                days_remaining = (reminder.due_on - today).days
                km_remaining = None
            else:
                base_date = last.performed_at if last else reminder.baseline_at
                base_km = last.odometer_km if last else reminder.baseline_odometer_km
                due_date = (
                    base_date + timedelta(days=reminder.interval_days)
                    if reminder.interval_days is not None
                    else None
                )
                due_km = (
                    base_km + reminder.interval_km
                    if base_km is not None and reminder.interval_km is not None
                    else None
                )
                days_remaining = (due_date - today).days if due_date is not None else None
                km_remaining = (
                    due_km - current if due_km is not None and current is not None else None
                )

            if (days_remaining is not None and days_remaining < 0) or (
                km_remaining is not None and km_remaining <= 0
            ):
                status = "overdue"
            elif (days_remaining is not None and days_remaining <= DUE_SOON_DAYS) or (
                km_remaining is not None and km_remaining <= DUE_SOON_KM
            ):
                status = "due_soon"
            elif days_remaining is not None or km_remaining is not None:
                status = "upcoming"
            else:
                status = "not_started"

            notices.append(
                ReminderNotice(
                    vehicle=vehicle.name,
                    service=_service_label(reminder.service_type),
                    status=status,
                    days_remaining=days_remaining,
                    km_remaining=km_remaining,
                )
            )
    return notices


def _notice_score(notice: ReminderNotice) -> float:
    if notice.days_remaining is not None:
        return float(notice.days_remaining)
    if notice.km_remaining is not None:
        return float(notice.km_remaining)
    return float("inf")


def _notice_text(notice: ReminderNotice) -> str:
    if notice.days_remaining is not None:
        if notice.days_remaining < 0:
            return f"{abs(notice.days_remaining)}d overdue"
        if notice.days_remaining == 0:
            return "due today"
        return f"in {notice.days_remaining}d"
    if notice.km_remaining is not None:
        if notice.km_remaining <= 0:
            return "due now"
        return f"in {round(notice.km_remaining):,} km"
    return "due"


def _digest_payload(
    notices: list[ReminderNotice],
    *,
    weekly: bool,
    today: date,
) -> dict[str, Any]:
    due = sorted(
        (notice for notice in notices if notice.status in ("overdue", "due_soon")),
        key=_notice_score,
    )
    upcoming = sorted(
        (notice for notice in notices if notice.status == "upcoming"),
        key=_notice_score,
    )
    lines = [f"{notice.service} · {notice.vehicle}: {_notice_text(notice)}" for notice in due[:5]]
    if weekly and upcoming:
        if lines:
            lines.append("")
        lines.append("Upcoming")
        lines.extend(
            f"{notice.service} · {notice.vehicle}: {_notice_text(notice)}"
            for notice in upcoming[:3]
        )
    if not lines:
        lines.append("Nothing due right now.")

    if weekly:
        title = "OdoJournal weekly summary"
    elif due:
        title = f"OdoJournal: {len(due)} service{'s' if len(due) != 1 else ''} due"
    else:
        title = "OdoJournal service digest"

    return {
        "title": title,
        "body": "\n".join(lines),
        "url": "/service",
        "tag": f"odojournal-digest-{today.isoformat()}",
    }


def _send_push(
    session: Session,
    subscriptions: list[PushSubscription],
    payload: dict[str, Any],
    settings: Settings,
) -> int:
    if not settings.push_enabled:
        return 0
    sent = 0
    for subscription in subscriptions:
        try:
            webpush(
                subscription_info={
                    "endpoint": subscription.endpoint,
                    "keys": {
                        "p256dh": subscription.p256dh,
                        "auth": subscription.auth,
                    },
                },
                data=json.dumps(payload),
                vapid_private_key=settings.vapid_private_key,
                vapid_claims={"sub": settings.vapid_subject},
                timeout=10,
            )
            subscription.failure_count = 0
            subscription.last_success_at = utcnow()
            sent += 1
        except WebPushException as error:
            status_code = getattr(error.response, "status_code", None)
            if status_code in (404, 410):
                session.delete(subscription)
            else:
                subscription.failure_count = (subscription.failure_count or 0) + 1
                logger.warning(
                    "Push delivery failed for subscription %s: %s",
                    subscription.id,
                    error,
                )
        except Exception:
            subscription.failure_count = (subscription.failure_count or 0) + 1
            logger.exception("Push delivery failed for subscription %s", subscription.id)
    session.flush()
    return sent


def _send_email(user: User, payload: dict[str, Any], settings: Settings) -> bool:
    if not settings.email_enabled or not user.email_notifications:
        return False
    if user.email.endswith("@users.invalid"):
        return False
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = user.email
    message["Subject"] = str(payload["title"])
    message.set_content(str(payload["body"]))
    try:
        if settings.smtp_ssl:
            smtp = smtplib.SMTP_SSL(
                settings.smtp_host,
                settings.smtp_port,
                timeout=10,
            )
        else:
            smtp = smtplib.SMTP(
                settings.smtp_host,
                settings.smtp_port,
                timeout=10,
            )
        with smtp:
            if settings.smtp_starttls and not settings.smtp_ssl:
                smtp.starttls()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(message)
        return True
    except Exception:
        logger.exception("Email notification failed for %s", user.id)
        return False


def _subscriptions(
    session: Session,
    user: User,
) -> list[PushSubscription]:
    return list(
        session.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id))
    )


def _stored_user(session: Session, user: User) -> User:
    """Load the caller in this request's session (dependency overrides may not)."""
    stored = session.get(User, user.id)
    if stored is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )
    return stored


def _settings_read(
    session: Session,
    user: User,
    settings: Settings,
) -> NotificationSettingsRead:
    count = session.scalar(
        select(func.count())
        .select_from(PushSubscription)
        .where(PushSubscription.user_id == user.id)
    )
    return NotificationSettingsRead(
        push_enabled=settings.push_enabled,
        email_enabled=settings.email_enabled,
        vapid_public_key=settings.vapid_public_key,
        digest_hour=user.notification_hour,
        timezone=user.notification_timezone,
        notify_due=user.notify_due,
        notify_weekly=user.notify_weekly,
        email_notifications=user.email_notifications,
        push_devices=int(count or 0),
    )


@router.get("/settings", response_model=NotificationSettingsRead)
def read_notification_settings(
    user: UserDependency,
    session: SessionDependency,
    settings: SettingsDependency,
) -> NotificationSettingsRead:
    """Return the account's digest preferences and channel availability."""
    return _settings_read(session, _stored_user(session, user), settings)


@router.patch("/settings", response_model=NotificationSettingsRead)
def update_notification_settings(
    payload: NotificationSettingsUpdate,
    user: UserDependency,
    session: SessionDependency,
    settings: SettingsDependency,
) -> NotificationSettingsRead:
    """Update digest hour, timezone, or channel preferences."""
    stored = _stored_user(session, user)
    changes = payload.model_dump(exclude_unset=True)
    if changes.get("email_notifications") is True and not settings.email_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email notifications are not configured.",
        )
    for field, value in changes.items():
        if value is None:
            continue
        column = {
            "digest_hour": "notification_hour",
            "timezone": "notification_timezone",
        }.get(field, field)
        setattr(stored, column, value)
    session.commit()
    return _settings_read(session, stored, settings)


@router.post("/subscriptions", status_code=status.HTTP_204_NO_CONTENT)
def save_subscription(
    payload: PushSubscriptionCreate,
    request: Request,
    user: UserDependency,
    session: SessionDependency,
    settings: SettingsDependency,
) -> Response:
    """Store or refresh one browser push subscription for the account."""
    if not settings.push_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Push notifications are not configured.",
        )
    if not payload.endpoint.startswith("https://"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="A push subscription endpoint must use HTTPS.",
        )
    existing = session.scalar(
        select(PushSubscription).where(PushSubscription.endpoint == payload.endpoint)
    )
    if existing is not None and existing.user_id != user.id:
        if existing.p256dh != payload.keys.p256dh or existing.auth != payload.keys.auth:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This push subscription belongs to another account.",
            )
        existing.user_id = user.id
    if existing is None:
        existing = PushSubscription(
            user_id=user.id,
            endpoint=payload.endpoint,
            p256dh=payload.keys.p256dh,
            auth=payload.keys.auth,
        )
        session.add(existing)
    else:
        existing.p256dh = payload.keys.p256dh
        existing.auth = payload.keys.auth
    user_agent = payload.user_agent or request.headers.get("user-agent")
    existing.user_agent = user_agent[:255] if user_agent else None
    existing.updated_at = utcnow()
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/subscriptions", status_code=status.HTTP_204_NO_CONTENT)
def remove_subscription(
    payload: PushSubscriptionDelete,
    user: UserDependency,
    session: SessionDependency,
) -> Response:
    """Remove this account's subscription for one browser endpoint."""
    subscription = session.scalar(
        select(PushSubscription).where(
            PushSubscription.user_id == user.id,
            PushSubscription.endpoint == payload.endpoint,
        )
    )
    if subscription is not None:
        session.delete(subscription)
        session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/test", response_model=NotificationTestResult)
def send_test_notification(
    user: UserDependency,
    session: SessionDependency,
    settings: SettingsDependency,
) -> NotificationTestResult:
    """Send a test notification to every configured channel for this account."""
    stored = _stored_user(session, user)
    subscriptions = _subscriptions(session, stored)
    payload = {
        "title": "OdoJournal notifications are working",
        "body": "You will receive maintenance digests at your chosen local hour.",
        "url": "/settings",
        "tag": "odojournal-test",
    }
    push_count = _send_push(session, subscriptions, payload, settings)
    email_sent = _send_email(stored, payload, settings)
    session.commit()
    return NotificationTestResult(push=push_count, email=email_sent)


def run_notification_cycle(
    session_factory: Any,
    settings: Settings,
    now: datetime | None = None,
) -> int:
    """Send due digests for accounts whose local hour has arrived.

    The caller runs this in a worker thread. It returns the number of accounts
    that attempted a delivery.
    """
    delivered = 0
    current = now or datetime.now(UTC)
    with session_factory() as session:
        users = session.scalars(select(User).where(or_(User.notify_due, User.notify_weekly))).all()
        for user in users:
            zone = _zone(user.notification_timezone)
            local_now = current.astimezone(zone)
            if local_now.hour < user.notification_hour:
                continue
            today = local_now.date()
            weekly = (
                user.notify_weekly and local_now.weekday() == 0 and user.last_weekly_on != today
            )
            due_window = user.notify_due and user.last_digest_on != today
            if not due_window and not weekly:
                continue

            subscriptions = _subscriptions(session, user)
            email_possible = (
                settings.email_enabled
                and user.email_notifications
                and not user.email.endswith("@users.invalid")
            )
            if not subscriptions and not email_possible:
                if due_window:
                    user.last_digest_on = today
                if weekly:
                    user.last_weekly_on = today
                session.commit()
                continue

            notices = _reminder_notices(session, user, today, zone)
            due = [notice for notice in notices if notice.status in ("overdue", "due_soon")]
            upcoming = [notice for notice in notices if notice.status == "upcoming"]
            if not due and not (weekly and upcoming):
                if due_window:
                    user.last_digest_on = today
                if weekly:
                    user.last_weekly_on = today
                session.commit()
                continue

            payload = _digest_payload(notices, weekly=weekly, today=today)
            push_count = _send_push(session, subscriptions, payload, settings)
            email_sent = _send_email(user, payload, settings)
            if due_window:
                user.last_digest_on = today
            if weekly:
                user.last_weekly_on = today
            session.commit()
            delivered += 1
            logger.info(
                "Notification digest for %s: push=%s email=%s",
                user.id,
                push_count,
                email_sent,
            )
    return delivered


async def notification_scheduler(app: FastAPI) -> None:
    """Run the digest cycle every few minutes inside the single API replica."""
    settings: Settings = app.state.settings
    if not (settings.push_enabled or settings.email_enabled):
        return
    while True:
        try:
            await asyncio.to_thread(
                run_notification_cycle,
                app.state.session_factory,
                settings,
            )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Notification cycle failed")
        await asyncio.sleep(NOTIFICATION_INTERVAL_SECONDS)


async def stop_notification_scheduler(task: asyncio.Task[None] | None) -> None:
    """Cancel and await a scheduler task if one was started."""
    if task is None:
        return
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task
