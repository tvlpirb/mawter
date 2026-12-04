"""Tests for environment-driven application settings."""

from __future__ import annotations

import pytest

from app.config import Settings, get_settings

ENV_VARS = ["DATABASE_URL", "API_HOST", "API_PORT", "CORS_ORIGINS"]


@pytest.fixture(autouse=True)
def _clear_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)


def test_defaults_match_documented_local_values() -> None:
    settings = Settings()

    assert settings.database_url == "sqlite:///var/dev.db"
    assert settings.api_host == "127.0.0.1"
    assert settings.api_port == 8000
    assert settings.cors_origins == ["http://localhost:5173"]


def test_environment_overrides(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "sqlite:///tmp/custom.db")
    monkeypatch.setenv("API_HOST", "0.0.0.0")
    monkeypatch.setenv("API_PORT", "9001")
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173,http://example.test")

    settings = Settings()

    assert settings.database_url == "sqlite:///tmp/custom.db"
    assert settings.api_host == "0.0.0.0"
    assert settings.api_port == 9001
    assert settings.cors_origins == ["http://localhost:5173", "http://example.test"]


def test_cors_origins_from_environment_with_spaces() -> None:
    import os

    os.environ["CORS_ORIGINS"] = " http://a.test , http://b.test "
    try:
        assert Settings().cors_origins == ["http://a.test", "http://b.test"]
    finally:
        del os.environ["CORS_ORIGINS"]


def test_get_settings_is_cached() -> None:
    assert get_settings() is get_settings()
