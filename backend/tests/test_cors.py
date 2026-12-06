"""Tests for CORS handling driven by ``CORS_ORIGINS``."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

ALLOWED = "http://localhost:5173"


def _client(settings: Settings) -> TestClient:
    app = create_app(settings)
    return TestClient(app)


def test_allowed_origin_receives_cors_header(tmp_path) -> None:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'cors.db'}",
        cors_origins=[ALLOWED],
    )
    client = _client(settings)

    response = client.get("/health", headers={"Origin": ALLOWED})

    assert response.headers.get("access-control-allow-origin") == ALLOWED


def test_disallowed_origin_receives_no_cors_header(tmp_path) -> None:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'cors.db'}",
        cors_origins=[ALLOWED],
    )
    client = _client(settings)

    response = client.get("/health", headers={"Origin": "http://evil.example"})

    assert "access-control-allow-origin" not in response.headers


def test_default_origin_is_frontend_dev_server(tmp_path) -> None:
    settings = Settings(database_url=f"sqlite:///{tmp_path / 'cors.db'}")

    assert settings.cors_origins == [ALLOWED]
    client = _client(settings)
    response = client.get("/health", headers={"Origin": ALLOWED})
    assert response.headers.get("access-control-allow-origin") == ALLOWED


def test_preflight_allows_vehicle_mutations(tmp_path) -> None:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'cors.db'}",
        cors_origins=[ALLOWED],
    )
    client = _client(settings)

    response = client.options(
        "/api/v1/vehicles",
        headers={
            "Origin": ALLOWED,
            "Access-Control-Request-Method": "POST",
        },
    )

    assert response.status_code == 200
    assert "POST" in response.headers["access-control-allow-methods"]
