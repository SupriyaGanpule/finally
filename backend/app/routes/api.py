"""REST endpoints under /api (PLAN.md §8)."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from .. import chat, services
from ..errors import ApiError
from ..market import sync_tracked_tickers
from ..state import AppState

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api")


def _state(request: Request) -> AppState:
    return request.app.state.finally_state


async def sync_tracking(state: AppState) -> None:
    """Make the market source track exactly watchlist ∪ open positions."""
    with state.db.transaction() as conn:
        desired = services.tracked_tickers(conn)
    try:
        await sync_tracked_tickers(state.source, desired)
    except Exception:  # never fail a user request because of the feed
        logger.exception("Failed to sync tracked tickers")


# --- System ----------------------------------------------------------------


@router.get("/health")
async def health() -> dict:
    return {"status": "ok"}


# --- Portfolio -------------------------------------------------------------


class TradeRequest(BaseModel):
    ticker: str
    quantity: float
    side: str


@router.get("/portfolio")
async def get_portfolio(request: Request) -> dict:
    state = _state(request)
    with state.db.transaction() as conn:
        return services.get_portfolio(conn, state.cache)


@router.post("/portfolio/trade")
async def post_trade(body: TradeRequest, request: Request) -> dict:
    state = _state(request)
    async with state.lock:
        with state.db.transaction() as conn:
            trade = services.execute_trade(conn, state.cache, body.ticker, body.quantity, body.side)
        await sync_tracking(state)
        with state.db.transaction() as conn:
            portfolio = services.get_portfolio(conn, state.cache)
    return {"trade": trade, "portfolio": portfolio}


@router.get("/portfolio/history")
async def get_history(request: Request) -> dict:
    state = _state(request)
    with state.db.transaction() as conn:
        return {"snapshots": services.get_history(conn)}


# --- Watchlist -------------------------------------------------------------


class WatchlistAdd(BaseModel):
    ticker: str


@router.get("/watchlist")
async def get_watchlist(request: Request) -> dict:
    state = _state(request)
    with state.db.transaction() as conn:
        return {"tickers": services.watchlist_with_prices(conn, state.cache)}


@router.post("/watchlist", status_code=201)
async def add_watchlist(body: WatchlistAdd, request: Request) -> dict:
    state = _state(request)
    async with state.lock:
        with state.db.transaction() as conn:
            result = services.add_to_watchlist(conn, body.ticker)
        await sync_tracking(state)
    return result


@router.delete("/watchlist/{ticker}", status_code=204)
async def delete_watchlist(ticker: str, request: Request) -> Response:
    state = _state(request)
    async with state.lock:
        with state.db.transaction() as conn:
            services.remove_from_watchlist(conn, ticker)
        await sync_tracking(state)
    return Response(status_code=204)


# --- Chat ------------------------------------------------------------------


class ChatRequest(BaseModel):
    message: str


@router.post("/chat")
async def post_chat(body: ChatRequest, request: Request) -> dict:
    state = _state(request)
    user_message = body.message.strip()
    if not user_message:
        raise ApiError("VALIDATION_ERROR", "message must not be empty")

    if state.settings.llm_mock:
        llm = chat.mock_response(user_message)
    else:
        with state.db.transaction() as conn:
            portfolio = services.get_portfolio(conn, state.cache)
            watchlist = services.watchlist_with_prices(conn, state.cache)
        history = chat.load_history(state.db, chat.HISTORY_FOR_LLM)
        messages = chat.build_messages(
            chat.build_context(portfolio, watchlist), history, user_message
        )
        llm = await chat.call_llm(
            messages,
            state.settings.llm_model,
            state.settings.llm_fallback_model,
            state.settings.llm_timeout,
        )

    async with state.lock:
        actions = await execute_actions(state, llm)

    reply = llm.message.strip()
    lines = chat.failure_lines(actions)
    if lines:
        reply = (reply + "\n\n" if reply else "") + "\n".join(lines)
    chat.store_exchange(state.db, user_message, reply, actions)
    return {"message": reply, "actions": actions}


async def execute_actions(state: AppState, llm: chat.LLMResponse) -> dict:
    """Run watchlist changes, then trades, each with the normal rules.

    Watchlist changes go first so "add PYPL and buy 5" works: the add starts
    the price feed before the trade looks up its price.
    """
    watch_results = []
    for change in llm.watchlist_changes:
        ticker = change.ticker.strip().upper()
        action = change.action.strip().lower()
        entry = {"ticker": ticker, "action": action, "status": "executed", "error": None}
        try:
            with state.db.transaction() as conn:
                if action == "add":
                    services.add_to_watchlist(conn, ticker)
                elif action == "remove":
                    services.remove_from_watchlist(conn, ticker)
                else:
                    raise ApiError("VALIDATION_ERROR", f"Unknown watchlist action {action!r}")
        except ApiError as exc:
            entry.update(status="failed", error=exc.code)
        watch_results.append(entry)
    if watch_results:
        await sync_tracking(state)

    trade_results = []
    for t in llm.trades:
        ticker = t.ticker.strip().upper()
        side = t.side.strip().lower()
        entry = {
            "ticker": ticker,
            "side": side,
            "quantity": t.quantity,
            "status": "executed",
            "price": None,
            "error": None,
        }
        try:
            with state.db.transaction() as conn:
                trade = services.execute_trade(conn, state.cache, ticker, t.quantity, side)
            entry["price"] = trade["price"]
        except ApiError as exc:
            entry.update(status="failed", error=exc.code)
        trade_results.append(entry)
    if trade_results:
        await sync_tracking(state)

    return {"trades": trade_results, "watchlist_changes": watch_results}


@router.get("/chat/history")
async def get_chat_history(request: Request) -> dict:
    state = _state(request)
    return {"messages": chat.load_history(state.db, chat.HISTORY_FOR_UI)}
