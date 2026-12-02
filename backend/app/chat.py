"""LLM chat: prompt building, structured-output call with fallback, mock mode,
action execution and persistence (PLAN.md §9)."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from .db import Database, new_id, utc_now
from .db.database import DEFAULT_USER
from .errors import ApiError

logger = logging.getLogger(__name__)

HISTORY_FOR_LLM = 20
HISTORY_FOR_UI = 50


# --- Structured output -----------------------------------------------------


class LLMTrade(BaseModel):
    ticker: str
    side: str
    quantity: float


class LLMWatchlistChange(BaseModel):
    ticker: str
    action: str


class LLMResponse(BaseModel):
    message: str
    trades: list[LLMTrade] = Field(default_factory=list)
    watchlist_changes: list[LLMWatchlistChange] = Field(default_factory=list)


RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "message": {"type": "string", "description": "Conversational reply shown to the user"},
        "trades": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "ticker": {"type": "string"},
                    "side": {"type": "string", "enum": ["buy", "sell"]},
                    "quantity": {"type": "number"},
                },
                "required": ["ticker", "side", "quantity"],
                "additionalProperties": False,
            },
        },
        "watchlist_changes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "ticker": {"type": "string"},
                    "action": {"type": "string", "enum": ["add", "remove"]},
                },
                "required": ["ticker", "action"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["message", "trades", "watchlist_changes"],
    "additionalProperties": False,
}

RESPONSE_FORMAT: dict[str, Any] = {
    "type": "json_schema",
    "json_schema": {"name": "finally_response", "strict": True, "schema": RESPONSE_SCHEMA},
}

SYSTEM_PROMPT = """You are FinAlly, an AI trading assistant inside a simulated trading \
workstation (fake money, market orders only, instant fills at the current price, no fees).

You can:
- Analyze the user's portfolio composition, risk concentration and P&L
- Suggest trades with brief reasoning
- Execute trades when the user asks or agrees (put them in "trades")
- Manage the watchlist proactively (put changes in "watchlist_changes")

Rules:
- Be concise and data-driven. Use the portfolio context provided.
- Only trade tickers that have a price in the context; to trade a new ticker, also add it \
to the watchlist in the same reply.
- Buys need enough cash; sells need enough shares. Quantities may be fractional.
- Never claim a trade happened unless you include it in "trades". The system reports \
failures to the user automatically.
- Always respond with valid JSON matching the schema: {"message": string, \
"trades": [{"ticker", "side": "buy"|"sell", "quantity"}], \
"watchlist_changes": [{"ticker", "action": "add"|"remove"}]}. \
Use empty arrays when there are no actions."""


def parse_llm_content(content: str | None) -> LLMResponse:
    """Parse the model's text into an LLMResponse. Raises ValueError if malformed.

    Tolerates ```json fences and surrounding prose around one JSON object.
    """
    if not content or not content.strip():
        raise ValueError("empty LLM response")
    text = content.strip()
    fence = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL)
    if fence:
        text = fence.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start == -1 or end <= start:
            raise ValueError("LLM response is not JSON") from None
        try:
            data = json.loads(text[start : end + 1])
        except json.JSONDecodeError as exc:
            raise ValueError(f"LLM response is not valid JSON: {exc}") from None
    if not isinstance(data, dict):
        raise ValueError("LLM response is not a JSON object")
    try:
        return LLMResponse.model_validate(data)
    except ValidationError as exc:
        raise ValueError(f"LLM response does not match schema: {exc}") from None


# --- Mock ------------------------------------------------------------------


def mock_response(user_message: str) -> LLMResponse:
    """Deterministic keyword mock (PLAN.md §9 LLM Mock Mode); first match wins."""
    text = user_message.lower()
    if "buy" in text:
        return LLMResponse(
            message="Mock: buying 1 AAPL.",
            trades=[LLMTrade(ticker="AAPL", side="buy", quantity=1)],
        )
    if "sell" in text:
        return LLMResponse(
            message="Mock: selling 1 AAPL.",
            trades=[LLMTrade(ticker="AAPL", side="sell", quantity=1)],
        )
    if "add" in text:
        return LLMResponse(
            message="Mock: adding PYPL to your watchlist.",
            watchlist_changes=[LLMWatchlistChange(ticker="PYPL", action="add")],
        )
    if "remove" in text:
        return LLMResponse(
            message="Mock: removing PYPL from your watchlist.",
            watchlist_changes=[LLMWatchlistChange(ticker="PYPL", action="remove")],
        )
    return LLMResponse(message="Mock: I'm FinAlly, your AI trading assistant.")


# --- Real LLM call ---------------------------------------------------------


async def _call_model(model: str, messages: list[dict], timeout: float) -> LLMResponse:
    import litellm  # imported lazily: slow import, unused in mock mode

    response = await litellm.acompletion(
        model=model,
        messages=messages,
        response_format=RESPONSE_FORMAT,
        timeout=timeout,
        num_retries=0,
    )
    content = response.choices[0].message.content
    return parse_llm_content(content)


async def call_llm(
    messages: list[dict], model: str, fallback_model: str, timeout: float = 30.0
) -> LLMResponse:
    """Call `model`; on any failure (429/5xx/timeout/malformed) retry once with
    `fallback_model`. Raises ApiError(LLM_ERROR) if both fail or no fallback."""
    try:
        return await _call_model(model, messages, timeout)
    except Exception as exc:  # noqa: BLE001 - any failure triggers the fallback
        logger.warning("LLM call to %s failed: %s", model, _short(exc))
        first_error = exc
    if fallback_model:
        try:
            return await _call_model(fallback_model, messages, timeout)
        except Exception as exc:  # noqa: BLE001
            logger.warning("LLM fallback %s failed: %s", fallback_model, _short(exc))
            raise ApiError("LLM_ERROR", f"The AI assistant is unavailable: {_short(exc)}") from exc
    raise ApiError(
        "LLM_ERROR", f"The AI assistant is unavailable: {_short(first_error)}"
    ) from first_error


def _short(exc: BaseException, limit: int = 200) -> str:
    text = f"{type(exc).__name__}: {exc}"
    return text if len(text) <= limit else text[: limit - 1] + "…"


# --- Prompt ----------------------------------------------------------------


def build_context(portfolio: dict, watchlist: list[dict]) -> str:
    ctx = {
        "cash_balance": portfolio["cash_balance"],
        "total_value": portfolio["total_value"],
        "unrealized_pnl": portfolio["unrealized_pnl"],
        "positions": portfolio["positions"],
        "watchlist": [{"ticker": w["ticker"], "price": w["price"]} for w in watchlist],
    }
    return "Current portfolio context (live prices, USD):\n" + json.dumps(ctx)


def build_messages(context: str, history: list[dict], user_message: str) -> list[dict]:
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "system", "content": context},
    ]
    for msg in history:
        content = msg["content"]
        if msg["role"] == "assistant" and msg.get("actions"):
            content += "\n[executed actions: " + json.dumps(msg["actions"]) + "]"
        messages.append({"role": msg["role"], "content": content})
    messages.append({"role": "user", "content": user_message})
    return messages


# --- Persistence -----------------------------------------------------------


def load_history(db: Database, limit: int, user_id: str = DEFAULT_USER) -> list[dict]:
    """Last `limit` chat messages, oldest first."""
    with db.transaction() as conn:
        rows = conn.execute(
            "SELECT id, role, content, actions, created_at FROM chat_messages "
            "WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
    return [
        {
            "id": r["id"],
            "role": r["role"],
            "content": r["content"],
            "actions": json.loads(r["actions"]) if r["actions"] else None,
            "created_at": r["created_at"],
        }
        for r in reversed(rows)
    ]


def store_exchange(
    db: Database, user_message: str, reply: str, actions: dict, user_id: str = DEFAULT_USER
) -> None:
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO chat_messages (id, user_id, role, content, actions, created_at) "
            "VALUES (?, ?, 'user', ?, NULL, ?)",
            (new_id(), user_id, user_message, utc_now()),
        )
        conn.execute(
            "INSERT INTO chat_messages (id, user_id, role, content, actions, created_at) "
            "VALUES (?, ?, 'assistant', ?, ?, ?)",
            (new_id(), user_id, reply, json.dumps(actions), utc_now()),
        )


# --- Failure lines ---------------------------------------------------------

_ERROR_TEXT = {
    "INSUFFICIENT_CASH": "insufficient cash",
    "INSUFFICIENT_SHARES": "insufficient shares",
    "NO_PRICE": "no price available",
    "VALIDATION_ERROR": "invalid request",
    "ALREADY_EXISTS": "already on the watchlist",
    "NOT_FOUND": "not on the watchlist",
}


def failure_lines(actions: dict) -> list[str]:
    lines = []
    for t in actions["trades"]:
        if t["status"] == "failed":
            reason = _ERROR_TEXT.get(t["error"], t["error"])
            lines.append(f"⚠ Could not {t['side']} {t['quantity']:g} {t['ticker']}: {reason}")
    for w in actions["watchlist_changes"]:
        if w["status"] == "failed":
            reason = _ERROR_TEXT.get(w["error"], w["error"])
            verb = "add" if w["action"] == "add" else "remove"
            prep = "to" if verb == "add" else "from"
            lines.append(f"⚠ Could not {verb} {w['ticker']} {prep} the watchlist: {reason}")
    return lines


