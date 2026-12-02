"""Fixtures: a full app on a temp SQLite DB with a frozen simulator."""

from __future__ import annotations

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def make_settings(tmp_path: Path, **overrides) -> Settings:
    base = dict(
        db_path=tmp_path / "sub" / "finally.db",  # parent dir does not exist yet
        static_dir=tmp_path / "no-static",
        llm_mock=True,
        llm_model="openrouter/test-primary",
        llm_fallback_model="openrouter/test-fallback",
    )
    base.update(overrides)
    return Settings(**base)


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return make_settings(tmp_path)


@pytest.fixture
def client(settings: Settings, monkeypatch: pytest.MonkeyPatch):
    # Simulator: tick once at startup, then effectively never again, so tests
    # can set prices in the cache without them being overwritten.
    monkeypatch.setenv("MASSIVE_API_KEY", "")
    monkeypatch.setenv("MARKET_SIM_INTERVAL", "3600")
    monkeypatch.setenv("MARKET_SIM_SEED", "1")
    app = create_app(settings)
    with TestClient(app) as c:
        cache = app.state.finally_state.cache
        deadline = time.time() + 5
        # start() seeds 10 prices; the first simulator step writes 10 more
        while cache.version < 20 and time.time() < deadline:
            time.sleep(0.01)
        yield c


@pytest.fixture
def state(client: TestClient):
    return client.app.state.finally_state


@pytest.fixture
def set_price(state):
    def _set(ticker: str, price: float) -> None:
        state.cache.update(ticker, price)

    return _set
