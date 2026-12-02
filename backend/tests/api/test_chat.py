"""Chat: parsing, mock mode, fallback, action execution and persistence (PLAN.md §9)."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from app import chat
from app.errors import ApiError


def _completion(content: str):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])


# --- parsing ---------------------------------------------------------------


def test_parse_full():
    r = chat.parse_llm_content(
        json.dumps(
            {
                "message": "hi",
                "trades": [{"ticker": "AAPL", "side": "buy", "quantity": 2.5}],
                "watchlist_changes": [{"ticker": "PYPL", "action": "add"}],
            }
        )
    )
    assert r.message == "hi"
    assert r.trades[0].quantity == 2.5
    assert r.watchlist_changes[0].action == "add"


def test_parse_optional_arrays_and_fences():
    r = chat.parse_llm_content('Sure!\n```json\n{"message": "ok"}\n```')
    assert r.message == "ok" and r.trades == [] and r.watchlist_changes == []


def test_parse_embedded_object():
    assert chat.parse_llm_content('Here: {"message": "x", "trades": []} done').message == "x"


@pytest.mark.parametrize(
    "content",
    [None, "", "   ", "not json", "[1, 2]", '{"trades": []}', '{"message": "x", "trades": [{"ticker": "A"}]}'],
)
def test_parse_malformed(content):
    with pytest.raises(ValueError):
        chat.parse_llm_content(content)


def test_schema_requires_all_properties():
    schema = chat.RESPONSE_FORMAT["json_schema"]["schema"]
    assert set(schema["required"]) == {"message", "trades", "watchlist_changes"}
    assert chat.RESPONSE_FORMAT["json_schema"]["strict"] is True


# --- mock ------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "message", "n_trades", "n_watch"),
    [
        ("Please BUY something", "Mock: buying 1 AAPL.", 1, 0),
        ("sell it", "Mock: selling 1 AAPL.", 1, 0),
        ("buy and sell", "Mock: buying 1 AAPL.", 1, 0),
        ("add something", "Mock: adding PYPL to your watchlist.", 0, 1),
        ("remove it", "Mock: removing PYPL from your watchlist.", 0, 1),
        ("hello", "Mock: I'm FinAlly, your AI trading assistant.", 0, 0),
    ],
)
def test_mock_table(text, message, n_trades, n_watch):
    r = chat.mock_response(text)
    assert r.message == message
    assert len(r.trades) == n_trades and len(r.watchlist_changes) == n_watch


# --- call_llm fallback -----------------------------------------------------


async def test_call_llm_fallback_on_malformed(monkeypatch):
    calls = []

    async def fake(model, messages, response_format, timeout, num_retries):
        calls.append(model)
        assert timeout == 30.0 and response_format["type"] == "json_schema"
        return _completion("garbage" if model == "primary" else '{"message": "from fallback"}')

    import litellm

    monkeypatch.setattr(litellm, "acompletion", fake)
    r = await chat.call_llm([], "primary", "fallback")
    assert r.message == "from fallback"
    assert calls == ["primary", "fallback"]


async def test_call_llm_both_fail(monkeypatch):
    async def fake(**kwargs):
        raise TimeoutError("slow")

    import litellm

    monkeypatch.setattr(litellm, "acompletion", fake)
    with pytest.raises(ApiError) as ei:
        await chat.call_llm([], "primary", "fallback")
    assert ei.value.code == "LLM_ERROR" and ei.value.status == 502


async def test_call_llm_no_fallback(monkeypatch):
    calls = []

    async def fake(model, **kwargs):
        calls.append(model)
        raise RuntimeError("429")

    import litellm

    monkeypatch.setattr(litellm, "acompletion", fake)
    with pytest.raises(ApiError):
        await chat.call_llm([], "primary", "")
    assert calls == ["primary"]


# --- endpoint, mock mode ---------------------------------------------------


def test_chat_mock_buy_executes(client, set_price):
    set_price("AAPL", 190.12)
    resp = client.post("/api/chat", json={"message": "buy please"})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["message"] == "Mock: buying 1 AAPL."
    assert body["actions"] == {
        "trades": [
            {"ticker": "AAPL", "side": "buy", "quantity": 1.0, "status": "executed",
             "price": 190.12, "error": None}
        ],
        "watchlist_changes": [],
    }
    pf = client.get("/api/portfolio").json()
    assert pf["positions"][0]["ticker"] == "AAPL"


def test_chat_mock_sell_failure_appended(client):
    body = client.post("/api/chat", json={"message": "sell"}).json()
    t = body["actions"]["trades"][0]
    assert t["status"] == "failed" and t["error"] == "INSUFFICIENT_SHARES" and t["price"] is None
    assert body["message"].startswith("Mock: selling 1 AAPL.")
    assert "⚠ Could not sell 1 AAPL: insufficient shares" in body["message"]


def test_chat_mock_add_then_add_again(client, state):
    first = client.post("/api/chat", json={"message": "add"}).json()
    assert first["actions"]["watchlist_changes"] == [
        {"ticker": "PYPL", "action": "add", "status": "executed", "error": None}
    ]
    assert "PYPL" in state.source.get_tickers()
    second = client.post("/api/chat", json={"message": "add"}).json()
    assert second["actions"]["watchlist_changes"][0]["error"] == "ALREADY_EXISTS"
    assert "⚠" in second["message"]
    removed = client.post("/api/chat", json={"message": "remove"}).json()
    assert removed["actions"]["watchlist_changes"][0]["status"] == "executed"


def test_chat_history_persisted(client):
    client.post("/api/chat", json={"message": "hello"})
    client.post("/api/chat", json={"message": "sell"})
    msgs = client.get("/api/chat/history").json()["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant", "user", "assistant"]
    assert msgs[0] == {
        "id": msgs[0]["id"], "role": "user", "content": "hello", "actions": None,
        "created_at": msgs[0]["created_at"],
    }
    assert msgs[1]["actions"] == {"trades": [], "watchlist_changes": []}
    assert msgs[3]["actions"]["trades"][0]["status"] == "failed"


def test_chat_empty_message(client):
    resp = client.post("/api/chat", json={"message": "  "})
    assert resp.status_code == 400 and resp.json()["error"]["code"] == "VALIDATION_ERROR"


# --- endpoint, real path with patched LLM ---------------------------------


@pytest.fixture
def real_client(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from app.main import create_app
    from tests.api.conftest import make_settings

    monkeypatch.setenv("MASSIVE_API_KEY", "")
    monkeypatch.setenv("MARKET_SIM_INTERVAL", "3600")
    app = create_app(make_settings(tmp_path, llm_mock=False))
    with TestClient(app) as c:
        yield c


def test_chat_real_path_add_then_buy(real_client, monkeypatch):
    seen = {}

    async def fake(model, messages, **kwargs):
        seen["messages"] = messages
        return _completion(json.dumps({
            "message": "Adding PYPL and buying 2.",
            "trades": [{"ticker": "pypl", "side": "buy", "quantity": 2},
                       {"ticker": "AAPL", "side": "buy", "quantity": 1000000}],
            "watchlist_changes": [{"ticker": "PYPL", "action": "add"}],
        }))

    import litellm

    monkeypatch.setattr(litellm, "acompletion", fake)
    body = real_client.post("/api/chat", json={"message": "get me some PYPL"}).json()
    trades = body["actions"]["trades"]
    assert trades[0]["status"] == "executed" and trades[0]["ticker"] == "PYPL"
    assert trades[1]["error"] == "INSUFFICIENT_CASH"
    assert "⚠ Could not buy 1e+06 AAPL: insufficient cash" in body["message"]
    msgs = seen["messages"]
    assert msgs[0]["role"] == "system" and "FinAlly" in msgs[0]["content"]
    assert "cash_balance" in msgs[1]["content"]
    assert msgs[-1] == {"role": "user", "content": "get me some PYPL"}

    # Second turn: history (with actions) is sent to the model
    real_client.post("/api/chat", json={"message": "thanks"})
    contents = [m["content"] for m in seen["messages"]]
    assert "get me some PYPL" in contents
    assert any("executed actions" in c for c in contents)


def test_chat_real_path_llm_error(real_client, monkeypatch):
    async def fake(**kwargs):
        raise RuntimeError("boom")

    import litellm

    monkeypatch.setattr(litellm, "acompletion", fake)
    resp = real_client.post("/api/chat", json={"message": "buy AAPL"})
    assert resp.status_code == 502
    assert resp.json()["error"]["code"] == "LLM_ERROR"
    assert real_client.get("/api/portfolio").json()["positions"] == []
    assert real_client.get("/api/chat/history").json()["messages"] == []
