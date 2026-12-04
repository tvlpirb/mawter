"""Tests for the ``GET /health`` endpoint in both connectivity states."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import Settings
from app.db import build_engine
from app.main import create_app


def _app_for(tmp_path):
    return create_app(Settings(database_url=f"sqlite:///{tmp_path / 'health.db'}"))


def test_health_ok_when_database_connected(tmp_path) -> None:
    app = _app_for(tmp_path)
    client = TestClient(app)

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}
    app.state.engine.dispose()


def test_health_503_when_database_unavailable(tmp_path) -> None:
    app = _app_for(tmp_path)
    app.state.engine.dispose()
    app.state.engine = build_engine("sqlite:////nonexistent-dir-for-tests/down.db")
    client = TestClient(app)

    response = client.get("/health")

    assert response.status_code == 503
    assert response.json() == {"status": "unhealthy", "database": "disconnected"}
    app.state.engine.dispose()


def test_health_requires_no_authentication(tmp_path) -> None:
    app = _app_for(tmp_path)
    client = TestClient(app)

    assert client.get("/health").status_code == 200
    app.state.engine.dispose()
