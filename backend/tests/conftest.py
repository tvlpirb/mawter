"""Shared fixtures for tests that need the database schema."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.models import Base


@pytest.fixture
def app(tmp_path: Path) -> Iterator[FastAPI]:
    """Build an app backed by a temporary database with the schema created."""
    application = create_app(Settings(database_url=f"sqlite:///{tmp_path / 'test.db'}"))
    Base.metadata.create_all(application.state.engine)
    yield application
    application.state.engine.dispose()


@pytest.fixture
def client(app: FastAPI) -> TestClient:
    """Return a test client for the schema-backed app."""
    return TestClient(app)
