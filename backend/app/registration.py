"""Registration policy and single-use invite codes (ADR 0026)."""

from __future__ import annotations

import secrets
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import InviteCode, RegistrationSettings, utcnow

INVITE_HEADER = "X-OdoJournal-Invite-Code"
# Accepted during the staged rename while older PWAs may still be cached.
LEGACY_INVITE_HEADER = "X-Mawter-Invite-Code"
INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
INVITE_GROUPS = 4
INVITE_GROUP_SIZE = 4
_INVITE_LENGTH = INVITE_GROUPS * INVITE_GROUP_SIZE


class InviteCodeRejected(Exception):
    """The supplied code is unknown, used, or revoked."""


def registration_enabled(session: Session) -> bool:
    """Return the app-wide registration policy; missing means enabled."""
    setting = session.get(RegistrationSettings, 1)
    return setting is None or setting.registration_enabled


def set_registration_enabled(
    session: Session, *, enabled: bool, admin_id: UUID
) -> RegistrationSettings:
    """Create or update the singleton registration policy."""
    setting = session.get(RegistrationSettings, 1)
    if setting is None:
        setting = RegistrationSettings(
            id=1,
            registration_enabled=enabled,
            updated_by_id=admin_id,
        )
        session.add(setting)
    else:
        setting.registration_enabled = enabled
        setting.updated_by_id = admin_id
        setting.updated_at = utcnow()
    session.flush()
    return setting


def canonical_invite_code(value: str) -> str | None:
    """Normalize user input to the stored ``XXXX-XXXX-XXXX-XXXX`` form."""
    cleaned = "".join(character for character in value.upper() if character.isalnum())
    if len(cleaned) != _INVITE_LENGTH:
        return None
    if any(character not in INVITE_ALPHABET for character in cleaned):
        return None
    return "-".join(
        cleaned[index : index + INVITE_GROUP_SIZE]
        for index in range(0, _INVITE_LENGTH, INVITE_GROUP_SIZE)
    )


def _new_invite_code() -> str:
    raw = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(_INVITE_LENGTH))
    return "-".join(
        raw[index : index + INVITE_GROUP_SIZE]
        for index in range(0, _INVITE_LENGTH, INVITE_GROUP_SIZE)
    )


def generate_invite_code(session: Session) -> str:
    """Return a code that is not already in the database."""
    for _ in range(10):
        code = _new_invite_code()
        exists = session.scalar(select(InviteCode.id).where(InviteCode.code == code))
        if exists is None:
            return code
    raise RuntimeError("Could not allocate a unique invite code")


def claim_invite(session: Session, raw_code: str) -> InviteCode:
    """Consume an active code in the caller's transaction.

    The conditional update is the one-time-use guard: a used or revoked code
    changes no rows, so concurrent claims cannot both succeed.
    """
    code = canonical_invite_code(raw_code)
    if code is None:
        raise InviteCodeRejected
    claimed = session.execute(
        update(InviteCode)
        .where(
            InviteCode.code == code,
            InviteCode.used_at.is_(None),
            InviteCode.revoked_at.is_(None),
        )
        .values(used_at=utcnow())
    )
    if claimed.rowcount != 1:
        raise InviteCodeRejected
    invite = session.scalar(select(InviteCode).where(InviteCode.code == code))
    if invite is None:
        raise InviteCodeRejected
    return invite


def invite_status(invite: InviteCode) -> str:
    """Return the API status for a code."""
    if invite.used_at is not None:
        return "used"
    if invite.revoked_at is not None:
        return "revoked"
    return "active"
