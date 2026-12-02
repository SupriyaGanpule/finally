# FinAlly Backend

FastAPI backend for the FinAlly AI Trading Workstation (spec: `planning/PLAN.md` §5–§9).

## Run

```bash
cd backend
uv sync
uv run uvicorn app.main:app --port 8000          # add LLM_MOCK=true for the mock LLM
```

On startup the app creates/seeds the SQLite DB, starts the market source (watchlist ∪ held
tickers), and runs a background task that snapshots the portfolio every 30s and thins
snapshots older than 24h to one per hour. If a static directory exists it is served at `/`
after all `/api/*` routes.

## Structure

- `app/main.py` — `create_app()` factory + module-level `app`; lifespan, static mount
- `app/config.py` — `Settings.from_env()`; loads `<project root>/.env` if present
- `app/db/` — `schema.sql`, `Database` (lazy init, seed, `transaction()`)
- `app/services.py` — portfolio valuation, trade rules, watchlist, snapshots/thinning
- `app/chat.py` — LLM prompt, structured output schema, parsing, fallback, mock
- `app/routes/api.py` — all `/api/*` REST endpoints
- `app/errors.py` — `ApiError` + handlers for the `{"error": {"code", "message"}}` envelope
- `app/market/` — market data subsystem (simulator / Massive, price cache, SSE)
- `tests/market/`, `tests/api/` — pytest suites

## Environment Variables

| Var | Default | Effect |
|---|---|---|
| `DB_PATH` | `<project root>/db/finally.db` | SQLite file (parent dir created) |
| `STATIC_DIR` | `<backend>/static` | Frontend export served at `/` if it exists |
| `LLM_MOCK` | `false` | `true` → deterministic keyword mock (PLAN.md §9) |
| `LLM_MODEL` | `openrouter/nvidia/nemotron-3.5-super-vl:free` | Primary LiteLLM model |
| `LLM_FALLBACK_MODEL` | `openrouter/baidu/ernie-5.5-flash-preview:free` | Tried once on failure; set empty to disable |
| `OPENROUTER_API_KEY` | — | Required for the real LLM |
| `MASSIVE_API_KEY` | empty | Non-empty → real market data |
| `MARKET_SIM_INTERVAL` / `MARKET_SIM_SEED` / `MASSIVE_POLL_INTERVAL` | | Market data tuning |

## Tests

```bash
uv run pytest                 # all tests (dev group is installed by default)
uv run pytest --cov=app
uv run ruff check app tests
```
