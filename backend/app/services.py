"""Business logic: portfolio valuation, trade execution, watchlist, snapshots.

All functions are synchronous and operate on one SQLite connection inside a
transaction opened by the caller (see Database.transaction()).
"""

from __future__ import annotations

import math
import re
import sqlite3
from datetime import UTC, datetime, timedelta

from .db.database import DEFAULT_USER, new_id, utc_now
from .errors import ApiError
from .market import PriceCache

EPSILON = 1e-9
TICKER_RE = re.compile(r"^[A-Z]{1,5}(\.[A-Z]{1,2})?$")


def _money(value: float) -> float:
    return round(value, 2)


def validate_ticker(raw: object) -> str:
    """Uppercase + validate against the watchlist/trade ticker format."""
    ticker = str(raw or "").strip().upper()
    if not TICKER_RE.fullmatch(ticker):
        raise ApiError("VALIDATION_ERROR", f"Invalid ticker format: {raw!r}")
    return ticker


# --- Portfolio -------------------------------------------------------------


def get_cash(conn: sqlite3.Connection, user_id: str = DEFAULT_USER) -> float:
    row = conn.execute(
        "SELECT cash_balance FROM users_profile WHERE id = ?", (user_id,)
    ).fetchone()
    return float(row["cash_balance"]) if row else 0.0


def get_positions(conn: sqlite3.Connection, user_id: str = DEFAULT_USER) -> list[sqlite3.Row]:
    return conn.execute(
        "SELECT ticker, quantity, avg_cost FROM positions WHERE user_id = ? ORDER BY ticker",
        (user_id,),
    ).fetchall()


def compute_total_value(
    conn: sqlite3.Connection, cache: PriceCache, user_id: str = DEFAULT_USER
) -> float:
    total = get_cash(conn, user_id)
    for pos in get_positions(conn, user_id):
        price = cache.get_price(pos["ticker"])
        total += pos["quantity"] * (price if price is not None else pos["avg_cost"])
    return total


def get_portfolio(
    conn: sqlite3.Connection, cache: PriceCache, user_id: str = DEFAULT_USER
) -> dict:
    """Portfolio in the GET /api/portfolio shape."""
    cash = get_cash(conn, user_id)
    positions = []
    total_mv = 0.0
    total_pnl = 0.0
    for pos in get_positions(conn, user_id):
        qty, avg = float(pos["quantity"]), float(pos["avg_cost"])
        cached = cache.get_price(pos["ticker"])
        price = cached if cached is not None else avg
        market_value = qty * price
        pnl = (price - avg) * qty
        total_mv += market_value
        total_pnl += pnl
        positions.append(
            {
                "ticker": pos["ticker"],
                "quantity": qty,
                "avg_cost": _money(avg),
                "current_price": _money(price),
                "market_value": _money(market_value),
                "unrealized_pnl": _money(pnl),
                "pnl_percent": round((price - avg) / avg * 100, 2) if avg else 0.0,
            }
        )
    return {
        "cash_balance": _money(cash),
        "total_value": _money(cash + total_mv),
        "unrealized_pnl": _money(total_pnl),
        "positions": positions,
    }


def record_snapshot(
    conn: sqlite3.Connection, cache: PriceCache, user_id: str = DEFAULT_USER
) -> float:
    total = compute_total_value(conn, cache, user_id)
    conn.execute(
        "INSERT INTO portfolio_snapshots (id, user_id, total_value, recorded_at) "
        "VALUES (?, ?, ?, ?)",
        (new_id(), user_id, _money(total), utc_now()),
    )
    return total


def get_history(conn: sqlite3.Connection, user_id: str = DEFAULT_USER) -> list[dict]:
    rows = conn.execute(
        "SELECT total_value, recorded_at FROM portfolio_snapshots "
        "WHERE user_id = ? ORDER BY recorded_at, rowid",
        (user_id,),
    ).fetchall()
    return [{"total_value": r["total_value"], "recorded_at": r["recorded_at"]} for r in rows]


def _iso(dt: datetime) -> str:
    return dt.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def thin_snapshots(
    conn: sqlite3.Connection,
    user_id: str = DEFAULT_USER,
    now: datetime | None = None,
) -> int:
    """For snapshots older than 24h keep only the last one per hour. Returns rows deleted."""
    cutoff = _iso((now or datetime.now(UTC)) - timedelta(hours=24))
    cur = conn.execute(
        """
        DELETE FROM portfolio_snapshots
        WHERE user_id = :user AND recorded_at < :cutoff AND id NOT IN (
            SELECT id FROM (
                SELECT id, ROW_NUMBER() OVER (
                    PARTITION BY substr(recorded_at, 1, 13)
                    ORDER BY recorded_at DESC, rowid DESC
                ) AS rn
                FROM portfolio_snapshots
                WHERE user_id = :user AND recorded_at < :cutoff
            ) WHERE rn = 1
        )
        """,
        {"user": user_id, "cutoff": cutoff},
    )
    return cur.rowcount


# --- Trades ----------------------------------------------------------------


def execute_trade(
    conn: sqlite3.Connection,
    cache: PriceCache,
    ticker: object,
    quantity: object,
    side: object,
    user_id: str = DEFAULT_USER,
) -> dict:
    """Validate and execute a market order (PLAN.md §7 Trade Rules).

    Must run inside a transaction: cash, position, trade log and snapshot are
    written together. Returns the trade record. Raises ApiError on rejection.
    """
    side = str(side or "").strip().lower()
    if side not in ("buy", "sell"):
        raise ApiError("VALIDATION_ERROR", "side must be 'buy' or 'sell'")
    if isinstance(quantity, bool):
        raise ApiError("VALIDATION_ERROR", "quantity must be a positive number")
    try:
        qty = float(quantity)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        raise ApiError("VALIDATION_ERROR", "quantity must be a positive number") from None
    if not math.isfinite(qty) or qty <= 0:
        raise ApiError("VALIDATION_ERROR", "quantity must be a positive number")
    ticker = validate_ticker(ticker)

    price = cache.get_price(ticker)
    if price is None:
        raise ApiError("NO_PRICE", f"No price available for {ticker} yet")

    cash = get_cash(conn, user_id)
    pos = conn.execute(
        "SELECT quantity, avg_cost FROM positions WHERE user_id = ? AND ticker = ?",
        (user_id, ticker),
    ).fetchone()
    old_qty = float(pos["quantity"]) if pos else 0.0
    old_avg = float(pos["avg_cost"]) if pos else 0.0
    now = utc_now()
    cost = qty * price

    if side == "buy":
        if cash < cost:
            raise ApiError("INSUFFICIENT_CASH", f"Need ${cost:,.2f}, have ${cash:,.2f}")
        new_qty = old_qty + qty
        new_avg = (old_qty * old_avg + qty * price) / new_qty
        new_cash = cash - cost
        if pos:
            conn.execute(
                "UPDATE positions SET quantity = ?, avg_cost = ?, updated_at = ? "
                "WHERE user_id = ? AND ticker = ?",
                (new_qty, new_avg, now, user_id, ticker),
            )
        else:
            conn.execute(
                "INSERT INTO positions (id, user_id, ticker, quantity, avg_cost, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (new_id(), user_id, ticker, new_qty, new_avg, now),
            )
    else:
        if old_qty + EPSILON < qty:
            raise ApiError(
                "INSUFFICIENT_SHARES", f"Cannot sell {qty:g} {ticker}; you hold {old_qty:g}"
            )
        new_qty = old_qty - qty
        new_cash = cash + cost
        if new_qty <= EPSILON:
            conn.execute(
                "DELETE FROM positions WHERE user_id = ? AND ticker = ?", (user_id, ticker)
            )
        else:
            conn.execute(
                "UPDATE positions SET quantity = ?, updated_at = ? "
                "WHERE user_id = ? AND ticker = ?",
                (new_qty, now, user_id, ticker),
            )

    conn.execute("UPDATE users_profile SET cash_balance = ? WHERE id = ?", (new_cash, user_id))
    trade = {
        "id": new_id(),
        "ticker": ticker,
        "side": side,
        "quantity": qty,
        "price": price,
        "executed_at": now,
    }
    conn.execute(
        "INSERT INTO trades (id, user_id, ticker, side, quantity, price, executed_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (trade["id"], user_id, ticker, side, qty, price, now),
    )
    record_snapshot(conn, cache, user_id)
    return trade


# --- Watchlist -------------------------------------------------------------


def get_watchlist(conn: sqlite3.Connection, user_id: str = DEFAULT_USER) -> list[sqlite3.Row]:
    return conn.execute(
        "SELECT ticker, added_at FROM watchlist WHERE user_id = ? ORDER BY added_at, rowid",
        (user_id,),
    ).fetchall()


def watchlist_with_prices(
    conn: sqlite3.Connection, cache: PriceCache, user_id: str = DEFAULT_USER
) -> list[dict]:
    out = []
    for row in get_watchlist(conn, user_id):
        update = cache.get(row["ticker"])
        out.append(
            {
                "ticker": row["ticker"],
                "price": update.price if update else None,
                "previous_price": update.previous_price if update else None,
                "added_at": row["added_at"],
            }
        )
    return out


def add_to_watchlist(
    conn: sqlite3.Connection, ticker: object, user_id: str = DEFAULT_USER
) -> dict:
    ticker = validate_ticker(ticker)
    exists = conn.execute(
        "SELECT 1 FROM watchlist WHERE user_id = ? AND ticker = ?", (user_id, ticker)
    ).fetchone()
    if exists:
        raise ApiError("ALREADY_EXISTS", f"{ticker} is already on the watchlist")
    now = utc_now()
    conn.execute(
        "INSERT INTO watchlist (id, user_id, ticker, added_at) VALUES (?, ?, ?, ?)",
        (new_id(), user_id, ticker, now),
    )
    return {"ticker": ticker, "added_at": now}


def remove_from_watchlist(
    conn: sqlite3.Connection, ticker: object, user_id: str = DEFAULT_USER
) -> str:
    t = str(ticker or "").strip().upper()
    cur = conn.execute("DELETE FROM watchlist WHERE user_id = ? AND ticker = ?", (user_id, t))
    if cur.rowcount == 0:
        raise ApiError("NOT_FOUND", f"{t or ticker!r} is not on the watchlist")
    return t


def tracked_tickers(conn: sqlite3.Connection, user_id: str = DEFAULT_USER) -> list[str]:
    """Watchlist ∪ open positions (watchlist order first)."""
    seen: dict[str, None] = {}
    for row in get_watchlist(conn, user_id):
        seen[row["ticker"]] = None
    for row in get_positions(conn, user_id):
        seen[row["ticker"]] = None
    return list(seen)
