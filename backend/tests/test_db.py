"""Tests for engine creation, connectivity checks, and startup enforcement."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db import (
    DatabaseUnavailable,
    build_engine,
    build_session_factory,
    check_database,
    lifespan,
    require_database,
)


def _healthy_engine(tmp_path) -> Engine:
    return build_engine(f"sqlite:///{tmp_path / 'healthy.db'}")


def _unreachable_engine() -> Engine:
    # A directory that does not exist cannot host a SQLite file.
    return build_engine("sqlite:////nonexistent-dir-for-tests/car-logger.db")


def test_check_database_true_for_healthy_sqlite(tmp_path) -> None:
    engine = _healthy_engine(tmp_path)

    assert check_database(engine) is True
    engine.dispose()


def test_check_database_false_for_unreachable_url() -> None:
    engine = _unreachable_engine()

    assert check_database(engine) is False
    engine.dispose()


def test_require_database_raises_for_unreachable_url() -> None:
    engine = _unreachable_engine()

    with pytest.raises(DatabaseUnavailable):
        require_database(engine)
    engine.dispose()


def test_require_database_passes_for_healthy_sqlite(tmp_path) -> None:
    engine = _healthy_engine(tmp_path)

    require_database(engine)  # must not raise
    engine.dispose()


def test_session_factory_yields_working_sessions(tmp_path) -> None:
    engine = _healthy_engine(tmp_path)
    factory = build_session_factory(engine)

    with factory() as session:
        assert session.execute(text("SELECT 1")).scalar_one() == 1

    engine.dispose()


def test_sqlite_foreign_keys_are_enabled(tmp_path) -> None:
    engine = _healthy_engine(tmp_path)

    with engine.connect() as connection:
        assert connection.execute(text("PRAGMA foreign_keys")).scalar_one() == 1

    engine.dispose()


def test_lifespan_raises_when_database_unreachable() -> None:
    engine = _unreachable_engine()
    app = SimpleNamespace(state=SimpleNamespace(engine=engine))

    async def run() -> None:
        async with lifespan(app):  # type: ignore[arg-type]
            pytest.fail("lifespan must not yield when the database is down")

    with pytest.raises(DatabaseUnavailable):
        asyncio.run(run())
    engine.dispose()
