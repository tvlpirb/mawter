"""Application settings loaded from the environment.

Every supported variable is documented in the repository-root ``.env.example``.
Values fall back to local-development defaults when unset.
"""

from __future__ import annotations

import base64
import binascii
from functools import lru_cache
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration for the backend API."""

    model_config = SettingsConfigDict(env_file=None, extra="ignore")

    database_url: str = "sqlite:///var/dev.db"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]
    # Clerk issuer URL (e.g. https://your-app.clerk.accounts.dev). Tokens are
    # verified against its JWKS; when unset it is derived from the publishable
    # key, and if neither is present every API request is rejected.
    clerk_issuer: str = ""
    # Optional override; defaults to "{issuer}/.well-known/jwks.json".
    clerk_jwks_url: str = ""
    # The frontend's publishable key (`pk_test_…`/`pk_live_…`). Its base64
    # payload contains the instance host, which is the token issuer.
    vite_clerk_publishable_key: str = ""
    # Clerk webhook signing secret (`whsec_…`). The API stays usable without
    # it, but profile updates and account deletions are not delivered (ADR
    # 0028).
    clerk_webhook_secret: str = ""
    # Comma-separated account emails allowed to use /api/v1/admin. This only
    # works when the provider's token includes an email claim (ADR 0027).
    admin_emails: Annotated[list[str], NoDecode] = []
    # Comma-separated provider subject (Clerk user ID) allowlist. This is the
    # reliable admin bootstrap because the subject is always in the verified
    # token (ADR 0027).
    admin_user_ids: Annotated[list[str], NoDecode] = []
    # Per-user attachment quota. Admins can change individual quotas through
    # the admin API; this is the value new accounts receive.
    default_attachment_quota_bytes: int = 50 * 1024 * 1024
    # Where content-addressed attachment files are stored. Relative paths are
    # resolved from the backend working directory.
    attachment_storage_dir: str = "var/attachments"
    # Web Push VAPID keys. Generate with `npx web-push generate-vapid-keys`
    # (or py-vapid). Empty keys leave push disabled.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:notifications@odojournal.local"
    # Optional SMTP delivery. Email stays disabled until a host and From
    # address are configured; every field is off by default.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_starttls: bool = True
    smtp_ssl: bool = False

    @field_validator("cors_origins", "admin_emails", "admin_user_ids", mode="before")
    @classmethod
    def _split_list(cls, value: object) -> object:
        """Accept a comma-separated string (as used in ``.env``) or a list."""
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    def is_admin_email(self, email: str) -> bool:
        """Whether an account email is on the admin allowlist."""
        normalized = email.strip().lower()
        return any(admin.lower() == normalized for admin in self.admin_emails)

    def is_admin_identity(self, email: str, provider_subject: str) -> bool:
        """Whether the verified account is an administrator.

        Clerk session tokens do not include email by default, so the provider
        subject is the reliable allowlist key. Email matching remains for
        deployments that add the claim to their token template (ADR 0027).
        """
        subject = provider_subject.strip()
        if subject and any(subject == admin.strip() for admin in self.admin_user_ids):
            return True
        return self.is_admin_email(email)

    @property
    def push_enabled(self) -> bool:
        """Whether Web Push can be offered to clients."""
        return bool(self.vapid_public_key.strip() and self.vapid_private_key.strip())

    @property
    def email_enabled(self) -> bool:
        """Whether SMTP delivery can be offered to clients."""
        return bool(self.smtp_host.strip() and self.smtp_from.strip())

    def resolved_issuer(self) -> str:
        """Return the token issuer, deriving it from the publishable key."""
        if self.clerk_issuer:
            return self.clerk_issuer.rstrip("/")
        key = self.vite_clerk_publishable_key.strip()
        if not key:
            return ""
        parts = key.split("_", 2)
        if len(parts) != 3:
            return ""
        payload = parts[2]
        payload += "=" * (-len(payload) % 4)
        try:
            host = base64.b64decode(payload).decode("utf-8").rstrip("$")
        except binascii.Error, UnicodeDecodeError:
            return ""
        return f"https://{host}" if host else ""

    def resolved_jwks_url(self) -> str:
        """Return the configured JWKS endpoint, deriving it from the issuer."""
        if self.clerk_jwks_url:
            return self.clerk_jwks_url
        issuer = self.resolved_issuer()
        if issuer:
            return f"{issuer}/.well-known/jwks.json"
        return ""


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings instance."""
    return Settings()
