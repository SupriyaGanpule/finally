"""API routes: status codes, response shapes and error envelope (PLAN.md §8)."""

from __future__ import annotations

import pytest

DEFAULT = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"]


def assert_error(resp, status: int, code: str) -> None:
    assert resp.status_code == status, resp.text
    body = resp.json()
    assert set(body) == {"error"}
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["message"], str) and body["error"]["message"]


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_db_created_in_missing_parent_dir(client, settings):
    assert settings.db_path.is_file()


def test_fresh_portfolio(client):
    resp = client.get("/api/portfolio")
    assert resp.status_code == 200
    assert resp.json() == {
        "cash_balance": 10000.0,
        "total_value": 10000.0,
        "unrealized_pnl": 0.0,
        "positions": [],
    }


def test_seed_snapshot_in_history(client):
    snaps = client.get("/api/portfolio/history").json()["snapshots"]
    assert len(snaps) == 1
    assert snaps[0]["total_value"] == 10000.0
    assert snaps[0]["recorded_at"].endswith("Z")


def test_default_watchlist_with_prices(client):
    tickers = client.get("/api/watchlist").json()["tickers"]
    assert [t["ticker"] for t in tickers] == DEFAULT
    for t in tickers:
        assert set(t) == {"ticker", "price", "previous_price", "added_at"}
        assert t["price"] > 0 and t["previous_price"] > 0


def test_buy_then_portfolio(client, set_price):
    set_price("AAPL", 190.0)
    resp = client.post("/api/portfolio/trade", json={"ticker": "aapl", "quantity": 10, "side": "buy"})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    trade = body["trade"]
    assert set(trade) == {"id", "ticker", "side", "quantity", "price", "executed_at"}
    assert trade["ticker"] == "AAPL" and trade["price"] == 190.0 and trade["quantity"] == 10
    assert body["portfolio"]["cash_balance"] == 8100.0

    set_price("AAPL", 195.0)
    pf = client.get("/api/portfolio").json()
    assert pf["total_value"] == 10050.0
    assert pf["unrealized_pnl"] == 50.0
    assert pf["positions"] == [
        {
            "ticker": "AAPL",
            "quantity": 10.0,
            "avg_cost": 190.0,
            "current_price": 195.0,
            "market_value": 1950.0,
            "unrealized_pnl": 50.0,
            "pnl_percent": 2.63,
        }
    ]
    # seed + post-trade snapshot
    assert len(client.get("/api/portfolio/history").json()["snapshots"]) == 2


@pytest.mark.parametrize(
    "body",
    [
        {"ticker": "AAPL", "quantity": 0, "side": "buy"},
        {"ticker": "AAPL", "quantity": -1, "side": "buy"},
        {"ticker": "AAPL", "quantity": 1, "side": "hold"},
        {"ticker": "AAPL!", "quantity": 1, "side": "buy"},
        {"ticker": "AAPL", "quantity": "lots", "side": "buy"},
        {"ticker": "AAPL", "side": "buy"},
        {},
    ],
)
def test_trade_validation_errors(client, body):
    assert_error(client.post("/api/portfolio/trade", json=body), 400, "VALIDATION_ERROR")


def test_trade_malformed_json(client):
    resp = client.post(
        "/api/portfolio/trade", content="not json", headers={"content-type": "application/json"}
    )
    assert_error(resp, 400, "VALIDATION_ERROR")


def test_trade_insufficient_cash(client, set_price):
    set_price("AAPL", 190.0)
    resp = client.post("/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 100, "side": "buy"})
    assert_error(resp, 400, "INSUFFICIENT_CASH")
    assert "$19,000.00" in resp.json()["error"]["message"]


def test_trade_insufficient_shares(client):
    resp = client.post("/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 1, "side": "sell"})
    assert_error(resp, 400, "INSUFFICIENT_SHARES")


def test_trade_no_price(client):
    resp = client.post("/api/portfolio/trade", json={"ticker": "ZZZZ", "quantity": 1, "side": "buy"})
    assert_error(resp, 400, "NO_PRICE")


def test_watchlist_add_remove(client, state):
    resp = client.post("/api/watchlist", json={"ticker": "pypl"})
    assert resp.status_code == 201
    assert set(resp.json()) == {"ticker", "added_at"}
    assert resp.json()["ticker"] == "PYPL"
    assert "PYPL" in state.source.get_tickers()
    assert state.cache.get_price("PYPL") is not None  # simulator prices it immediately

    assert_error(client.post("/api/watchlist", json={"ticker": "PYPL"}), 409, "ALREADY_EXISTS")

    resp = client.delete("/api/watchlist/PYPL")
    assert resp.status_code == 204 and resp.content == b""
    assert "PYPL" not in state.source.get_tickers()
    assert_error(client.delete("/api/watchlist/PYPL"), 404, "NOT_FOUND")


@pytest.mark.parametrize("ticker", ["", "TOOLONG", "AB1", "BRK.BBB", "A-B"])
def test_watchlist_bad_ticker(client, ticker):
    assert_error(client.post("/api/watchlist", json={"ticker": ticker}), 400, "VALIDATION_ERROR")


def test_watchlist_class_share_ok(client):
    assert client.post("/api/watchlist", json={"ticker": "brk.b"}).json()["ticker"] == "BRK.B"


def test_held_ticker_stays_tracked_after_watchlist_removal(client, state, set_price):
    set_price("TSLA", 200.0)
    client.post("/api/portfolio/trade", json={"ticker": "TSLA", "quantity": 2, "side": "buy"})
    assert client.delete("/api/watchlist/TSLA").status_code == 204
    assert "TSLA" in state.source.get_tickers()
    tickers = [t["ticker"] for t in client.get("/api/watchlist").json()["tickers"]]
    assert "TSLA" not in tickers

    # Sell everything: no longer watched nor held → feed stops
    resp = client.post("/api/portfolio/trade", json={"ticker": "TSLA", "quantity": 2, "side": "sell"})
    assert resp.status_code == 200
    assert resp.json()["portfolio"]["positions"] == []
    assert "TSLA" not in state.source.get_tickers()


def test_unknown_api_route_uses_envelope(client):
    assert_error(client.get("/api/nope"), 404, "NOT_FOUND")


def test_chat_history_empty(client):
    assert client.get("/api/chat/history").json() == {"messages": []}


def test_sse_route_registered(client):
    paths = {r.path for r in client.app.routes}
    assert "/api/stream/prices" in paths


def test_static_mount(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from app.main import create_app
    from tests.api.conftest import make_settings

    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text("<html>FinAlly</html>")
    monkeypatch.setenv("MASSIVE_API_KEY", "")
    app = create_app(make_settings(tmp_path, static_dir=static))
    with TestClient(app) as c:
        assert "FinAlly" in c.get("/").text
        assert c.get("/api/health").json() == {"status": "ok"}  # API not shadowed
