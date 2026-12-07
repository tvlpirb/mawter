"""Shared fixtures for tests that need the database schema.

Tests bypass the identity provider by overriding ``get_current_user`` with a
locally created account; real token verification is covered separately.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.main import create_app
from app.models import Base, User


@pytest.fixture
def app(tmp_path: Path) -> Iterator[FastAPI]:
    """Build an app backed by a temporary database with the schema created."""
    application = create_app(Settings(database_url=f"sqlite:///{tmp_path / 'test.db'}"))
    Base.metadata.create_all(application.state.engine)
    yield application
    application.state.engine.dispose()


@pytest.fixture
def make_user(app: FastAPI) -> Callable[..., User]:
    """Return a factory that creates accounts in the test database."""

    def create(
        subject: str = "test-user",
        email: str = "test@example.com",
        display_name: str | None = "Test User",
    ) -> User:
        with app.state.session_factory() as session:
            user = User(provider_subject=subject, email=email, display_name=display_name)
            session.add(user)
            session.commit()
            session.refresh(user)
            return user

    return create


@pytest.fixture
def act_as(app: FastAPI) -> Callable[[User], None]:
    """Switch the authenticated account for subsequent requests."""

    def switch(user: User) -> None:
        app.dependency_overrides[get_current_user] = lambda: user

    return switch


@pytest.fixture
def client(
    app: FastAPI,
    make_user: Callable[..., User],
    act_as: Callable[[User], None],
) -> TestClient:
    """Return a test client authenticated as a fresh account."""
    app.dependency_overrides[get_settings] = lambda: app.state.settings
    act_as(make_user())
    return TestClient(app)
