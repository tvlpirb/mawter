"""Health endpoint: reports overall status and database connectivity."""

from __future__ import annotations

from fastapi import APIRouter, Request, Response, status
from sqlalchemy.engine import Engine

from app.db import check_database

router = APIRouter(tags=["health"])


@router.get("/health")
def get_health(request: Request, response: Response) -> dict[str, str]:
    """Return service health, probing the database with ``SELECT 1``."""
    engine: Engine = request.app.state.engine
    if check_database(engine):
        response.status_code = status.HTTP_200_OK
        return {"status": "ok", "database": "connected"}

    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "unhealthy", "database": "disconnected"}
