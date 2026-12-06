"""Database engine, session factory, and startup connectivity enforcement.

The API must not start against an unavailable database: the lifespan below
checks connectivity once and raises, which makes the ASGI server exit non-zero
with the failure logged.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

logger = logging.getLogger(__name__)

# Seconds to wait before declaring the database unreachable. Applies to the
# startup check and to each health probe.
CONNECT_TIMEOUT_SECONDS = 3


class DatabaseUnavailable(RuntimeError):
    """Raised when the configured database cannot be reached."""


def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    """Turn on SQLite foreign-key enforcement so cascades actually apply."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def build_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy engine with a short connect timeout."""
    connect_args: dict[str, object] = {}
    if database_url.startswith("sqlite"):
        # SQLite's timeout is how long it waits on a locked database; an
        # unopenable path still fails immediately.
        connect_args["timeout"] = CONNECT_TIMEOUT_SECONDS
    elif database_url.startswith("postgresql"):
        connect_args["connect_timeout"] = CONNECT_TIMEOUT_SECONDS

    engine = create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)
    if database_url.startswith("sqlite"):
        event.listen(engine, "connect", _enable_sqlite_foreign_keys)
    return engine


def build_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Return a session factory bound to ``engine``."""
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_session(request: Request) -> Iterator[Session]:
    """Yield a database session bound to the application's engine."""
    factory: sessionmaker[Session] = request.app.state.session_factory
    with factory() as session:
        yield session


def check_database(engine: Engine) -> bool:
    """Run a cheap ``SELECT 1`` and report whether the database answered."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        logger.warning(
            "Database connectivity check failed for %s",
            engine.url.render_as_string(hide_password=True),
            exc_info=True,
        )
        return False
    return True


def _unreachable_message(engine: Engine) -> str:
    url = engine.url.render_as_string(hide_password=True)
    return f"Cannot reach the database at {url}"


def require_database(engine: Engine) -> None:
    """Raise :class:`DatabaseUnavailable` unless the database answers."""
    if not check_database(engine):
        raise DatabaseUnavailable(_unreachable_message(engine))


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Fail fast on an unreachable database, then dispose the engine on exit."""
    engine: Engine = app.state.engine
    if not check_database(engine):
        logger.error("Startup aborted: %s", _unreachable_message(engine))
        raise DatabaseUnavailable(_unreachable_message(engine))

    try:
        yield
    finally:
        engine.dispose()
