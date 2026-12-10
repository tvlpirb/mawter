"""Serve the built PWA from the API in single-container deployments."""

from __future__ import annotations

import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from starlette.staticfiles import StaticFiles

logger = logging.getLogger(__name__)

# API prefixes must not fall through to the SPA shell.
_RESERVED_PREFIXES = ("api/", "webhooks/")
_RESERVED_PATHS = {"api", "health", "webhooks"}


class _CachedStaticFiles(StaticFiles):
    """Static files with an explicit cache policy for immutable assets."""

    def __init__(self, *, directory: Path, cache_control: str) -> None:
        super().__init__(directory=str(directory), html=False)
        self.cache_control = cache_control

    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        response.headers.setdefault("Cache-Control", self.cache_control)
        return response


def _is_reserved(full_path: str) -> bool:
    return full_path in _RESERVED_PATHS or full_path.startswith(_RESERVED_PREFIXES)


def register_spa(app: FastAPI, directory: Path) -> None:
    """Register static mounts and a client-side-routing fallback.

    Call this after all API routers so their routes take precedence. If the
    directory is absent the API remains headless for development and tests.
    """
    if not directory.is_dir():
        return
    directory = directory.resolve()
    index = directory / "index.html"
    if not index.is_file():
        raise RuntimeError(f"frontend dist at {directory} has no index.html")

    for mount, cache_control in (
        ("/assets", "public, max-age=31536000, immutable"),
        ("/models", "public, max-age=2592000"),
        ("/icons", "public, max-age=2592000"),
        ("/licenses", "public, max-age=2592000"),
    ):
        asset_dir = directory / mount.removeprefix("/")
        if asset_dir.is_dir():
            app.mount(
                mount,
                _CachedStaticFiles(directory=asset_dir, cache_control=cache_control),
                name=f"spa{mount.replace('/', '-')}",
            )

    def spa_response(full_path: str) -> FileResponse:
        if _is_reserved(full_path):
            raise HTTPException(status_code=404)
        candidate = (directory / full_path).resolve()
        if full_path and candidate.is_relative_to(directory) and candidate.is_file():
            return FileResponse(candidate, headers={"Cache-Control": "no-cache"})
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    app.api_route(
        "/{full_path:path}",
        methods=["GET", "HEAD"],
        include_in_schema=False,
    )(spa_response)

    logger.info("Serving the built PWA from %s", directory)
