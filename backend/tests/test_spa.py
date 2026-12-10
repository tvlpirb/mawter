"""Single-container PWA serving and fallback behavior."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _dist(tmp_path: Path) -> Path:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "icons").mkdir()
    (dist / "index.html").write_text("<!doctype html><div id=root></div>", encoding="utf-8")
    (dist / "assets" / "app-abc123.js").write_text("console.log('app')", encoding="utf-8")
    (dist / "sw.js").write_text("self.addEventListener('fetch', () => {})", encoding="utf-8")
    (dist / "manifest.webmanifest").write_text('{"name":"Mawter"}', encoding="utf-8")
    (dist / "icons" / "icon-192.png").write_bytes(b"png")
    return dist


def _client(app) -> TestClient:
    return TestClient(app)


def _app(tmp_path: Path, dist: Path | None) -> TestClient:
    return _client(
        create_app(
            Settings(
                database_url=f"sqlite:///{tmp_path / 'spa.db'}",
                frontend_dist_dir=str(dist) if dist is not None else str(tmp_path / "missing"),
            )
        )
    )


def test_spa_serves_index_and_deep_links(tmp_path: Path) -> None:
    client = _app(tmp_path, _dist(tmp_path))

    root = client.get("/")
    deep = client.get("/vehicles/some-id/edit")

    assert root.status_code == 200
    assert root.text == "<!doctype html><div id=root></div>"
    assert root.headers["cache-control"] == "no-cache"
    assert deep.status_code == 200
    assert deep.text == root.text
    assert root.headers["x-content-type-options"] == "nosniff"


def test_hashed_assets_are_immutable_and_root_files_revalidate(tmp_path: Path) -> None:
    client = _app(tmp_path, _dist(tmp_path))

    asset = client.get("/assets/app-abc123.js")
    worker = client.get("/sw.js")
    manifest = client.get("/manifest.webmanifest")

    assert asset.status_code == 200
    assert asset.headers["cache-control"] == "public, max-age=31536000, immutable"
    assert worker.headers["cache-control"] == "no-cache"
    assert manifest.headers["cache-control"] == "no-cache"


def test_reserved_api_paths_do_not_fall_through_to_the_spa(tmp_path: Path) -> None:
    client = _app(tmp_path, _dist(tmp_path))

    assert client.get("/api/missing").status_code == 404
    assert client.get("/webhooks/missing").status_code == 404
    assert client.get("/api/v1/vehicles").status_code == 401


def test_missing_dist_leaves_the_api_headless(tmp_path: Path) -> None:
    client = _app(tmp_path, None)

    assert client.get("/").status_code == 404
