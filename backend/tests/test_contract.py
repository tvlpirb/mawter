"""Contract conformance: live ``/health`` payloads must match the OpenAPI doc."""

from __future__ import annotations

from pathlib import Path

import jsonschema
import yaml
from fastapi.testclient import TestClient

from app.config import Settings
from app.db import build_engine
from app.main import create_app

CONTRACT_PATH = Path(__file__).resolve().parents[2] / "docs" / "openapi.yaml"


def _load_contract() -> dict:
    with CONTRACT_PATH.open(encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def _resolve(schema: dict, root: dict) -> dict:
    """Inline a single ``$ref`` to ``#/components/...`` for jsonschema."""
    ref = schema.get("$ref")
    if ref is None:
        return schema
    node = root
    for part in ref.removeprefix("#/").split("/"):
        node = node[part]
    return node


def _response_schema(contract: dict, status_code: str) -> dict:
    response = contract["paths"]["/health"]["get"]["responses"][status_code]
    return _resolve(response["content"]["application/json"]["schema"], contract)


def test_contract_describes_health() -> None:
    contract = _load_contract()

    health = contract["paths"]["/health"]
    assert "get" in health
    assert {"200", "503"} <= set(health["get"]["responses"])


def test_healthy_payload_matches_contract(tmp_path) -> None:
    contract = _load_contract()
    app = create_app(Settings(database_url=f"sqlite:///{tmp_path / 'contract.db'}"))
    client = TestClient(app)

    response = client.get("/health")

    assert response.status_code == 200
    jsonschema.validate(response.json(), _response_schema(contract, "200"))
    app.state.engine.dispose()


def test_unhealthy_payload_matches_contract(tmp_path) -> None:
    contract = _load_contract()
    app = create_app(Settings(database_url=f"sqlite:///{tmp_path / 'contract.db'}"))
    app.state.engine.dispose()
    app.state.engine = build_engine("sqlite:////nonexistent-dir-for-tests/down.db")
    client = TestClient(app)

    response = client.get("/health")

    assert response.status_code == 503
    jsonschema.validate(response.json(), _response_schema(contract, "503"))
    app.state.engine.dispose()
