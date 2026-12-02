"""Portfolio math, trade rules, DB init and snapshot thinning (no HTTP)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app import services
from app.db import Database
from app.errors import ApiError
from app.market import PriceCache


@pytest.fixture
def db(tmp_path):
    d = Database(tmp_path / "x" / "t.db")
    d.initialize()
    return d


@pytest.fixture
def cache():
    c = PriceCache()
    c.update("AAPL", 100.0)
    return c


def trade(db, cache, ticker, qty, side):
    with db.transaction() as conn:
        return services.execute_trade(conn, cache, ticker, qty, side)


def portfolio(db, cache):
    with db.transaction() as conn:
        return services.get_portfolio(conn, cache)


def test_seed_is_idempotent(db):
    db.initialize()
    with db.transaction() as conn:
        assert conn.execute("SELECT COUNT(*) FROM users_profile").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM watchlist").fetchone()[0] == 10
        assert conn.execute("SELECT COUNT(*) FROM portfolio_snapshots").fetchone()[0] == 1


def test_weighted_average_cost(db, cache):
    trade(db, cache, "AAPL", 10, "buy")
    cache.update("AAPL", 130.0)
    trade(db, cache, "AAPL", 5, "buy")
    pos = portfolio(db, cache)["positions"][0]
    assert pos["quantity"] == 15
    assert pos["avg_cost"] == pytest.approx(110.0)
    assert portfolio(db, cache)["cash_balance"] == pytest.approx(10000 - 1000 - 650)


def test_sell_keeps_avg_and_loss_pnl(db, cache):
    trade(db, cache, "AAPL", 10, "buy")
    cache.update("AAPL", 80.0)
    trade(db, cache, "AAPL", 4, "sell")
    pf = portfolio(db, cache)
    pos = pf["positions"][0]
    assert pos["quantity"] == 6 and pos["avg_cost"] == 100.0
    assert pos["unrealized_pnl"] == -120.0 and pos["pnl_percent"] == -20.0
    assert pf["cash_balance"] == 9000 + 320
    assert pf["total_value"] == pytest.approx(9320 + 480)


def test_full_sell_deletes_position_and_rebuy_resets_cost(db, cache):
    trade(db, cache, "AAPL", 0.1, "buy")
    trade(db, cache, "AAPL", 0.05, "buy")
    trade(db, cache, "AAPL", 0.15, "sell")  # float residue absorbed by epsilon
    assert portfolio(db, cache)["positions"] == []
    cache.update("AAPL", 150.0)
    trade(db, cache, "AAPL", 1, "buy")
    assert portfolio(db, cache)["positions"][0]["avg_cost"] == 150.0


def test_buy_exact_cash(db, cache):
    trade(db, cache, "AAPL", 100, "buy")
    assert portfolio(db, cache)["cash_balance"] == 0.0
    with pytest.raises(ApiError) as ei:
        trade(db, cache, "AAPL", 0.01, "buy")
    assert ei.value.code == "INSUFFICIENT_CASH"


def test_oversell_rejected_and_nothing_written(db, cache):
    trade(db, cache, "AAPL", 1, "buy")
    with pytest.raises(ApiError) as ei:
        trade(db, cache, "AAPL", 1.5, "sell")
    assert ei.value.code == "INSUFFICIENT_SHARES"
    with db.transaction() as conn:
        assert conn.execute("SELECT COUNT(*) FROM trades").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM portfolio_snapshots").fetchone()[0] == 2


@pytest.mark.parametrize(
    ("ticker", "qty", "side", "code"),
    [
        ("AAPL", 0, "buy", "VALIDATION_ERROR"),
        ("AAPL", float("nan"), "buy", "VALIDATION_ERROR"),
        ("AAPL", float("inf"), "buy", "VALIDATION_ERROR"),
        ("AAPL", True, "buy", "VALIDATION_ERROR"),
        ("AAPL", 1, "short", "VALIDATION_ERROR"),
        ("123", 1, "buy", "VALIDATION_ERROR"),
        ("MSFT", 1, "buy", "NO_PRICE"),
    ],
)
def test_trade_rejections(db, cache, ticker, qty, side, code):
    with pytest.raises(ApiError) as ei:
        trade(db, cache, ticker, qty, side)
    assert ei.value.code == code


def test_missing_price_uses_avg_cost(db, cache):
    trade(db, cache, "AAPL", 2, "buy")
    cache.remove("AAPL")
    pos = portfolio(db, cache)["positions"][0]
    assert pos["current_price"] == 100.0 and pos["unrealized_pnl"] == 0.0


def test_trade_records_snapshot(db, cache):
    trade(db, cache, "AAPL", 1, "buy")
    with db.transaction() as conn:
        hist = services.get_history(conn)
    assert len(hist) == 2 and hist[-1]["total_value"] == 10000.0


def test_tracked_tickers_union(db, cache):
    cache.update("PYPL", 50.0)
    trade(db, cache, "PYPL", 1, "buy")
    with db.transaction() as conn:
        services.remove_from_watchlist(conn, "AAPL")
        tracked = services.tracked_tickers(conn)
    assert "AAPL" not in tracked and "PYPL" in tracked and len(tracked) == 10


def test_thin_snapshots(db):
    now = datetime(2026, 11, 30, 12, 0, tzinfo=UTC)

    def iso(dt):
        return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z")

    with db.transaction() as conn:
        conn.execute("DELETE FROM portfolio_snapshots")
        rows = []
        # 2 old hours with 3 snapshots each, plus 3 recent ones
        for h in (30, 26):
            for m in (0, 20, 40):
                rows.append(now - timedelta(hours=h) + timedelta(minutes=m))
        rows += [now - timedelta(minutes=m) for m in (1, 2, 3)]
        for i, dt in enumerate(rows):
            conn.execute(
                "INSERT INTO portfolio_snapshots (id, user_id, total_value, recorded_at) "
                "VALUES (?, 'default', ?, ?)",
                (f"id{i}", float(i), iso(dt)),
            )
        removed = services.thin_snapshots(conn, now=now)
        hist = services.get_history(conn)
    assert removed == 4
    assert [h["total_value"] for h in hist] == [2.0, 5.0, 8.0, 7.0, 6.0]
