"""FastAPI application factory."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app._version import __version__
from app.admin import router as admin_router
from app.auth import router as account_router
from app.config import Settings, get_settings
from app.db import build_engine, build_session_factory, lifespan
from app.fill_ups import router as fill_ups_router
from app.health import router as health_router
from app.maintenance import router as maintenance_router
from app.maintenance_reminders import router as maintenance_reminders_router
from app.spa import register_spa
from app.sync import router as sync_router
from app.vehicles import router as vehicles_router
from app.webhooks import router as webhooks_router


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the API application.

    ``settings`` is injectable for tests; production uses environment values.
    """
    resolved = settings or get_settings()

    app = FastAPI(
        title="Mawter API",
        version=__version__,
        lifespan=lifespan,
    )
    app.state.settings = resolved
    app.state.engine = build_engine(resolved.database_url)
    app.state.session_factory = build_session_factory(app.state.engine)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        """Keep the browser-facing headers that the old web leaf provided."""
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    app.include_router(health_router)
    app.include_router(account_router)
    app.include_router(vehicles_router)
    app.include_router(fill_ups_router)
    app.include_router(maintenance_router)
    app.include_router(maintenance_reminders_router)
    app.include_router(sync_router)
    app.include_router(admin_router)
    app.include_router(webhooks_router)
    register_spa(app, Path(resolved.frontend_dist_dir))
    return app


app = create_app()
