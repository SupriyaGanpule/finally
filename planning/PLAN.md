# FinAlly — AI Trading Workstation

## Project Specification

## 1. Vision

FinAlly (Finance Ally) is a visually stunning AI-powered trading workstation that streams live market data, lets users trade a simulated portfolio, and integrates an LLM chat assistant that can analyze positions and execute trades on the user's behalf. It looks and feels like a modern Bloomberg terminal with an AI copilot.

This is the capstone project for an agentic AI coding course. It is built entirely by Coding Agents demonstrating how orchestrated AI agents can produce a production-quality full-stack application. Agents interact through files in `planning/`.

## 2. User Experience

### First Launch

The user runs a single Docker command (or a provided start script). A browser opens to `http://localhost:8000`. No login, no signup. They immediately see:

- A watchlist of 10 default tickers with live-updating prices in a grid
- $10,000 in virtual cash
- A dark, data-rich trading terminal aesthetic
- An AI chat panel ready to assist

### What the User Can Do

- **Watch prices stream** — prices flash green (uptick) or red (downtick) with subtle CSS animations that fade
- **View sparkline mini-charts** — price action beside each ticker in the watchlist, accumulated on the frontend from the SSE stream since page load (sparklines fill in progressively)
- **Click a ticker** to see a larger detailed chart in the main chart area
- **Buy and sell shares** — market orders only, instant fill at current price, no fees, no confirmation dialog
- **Monitor their portfolio** — a heatmap (treemap) showing positions sized by weight and colored by P&L, plus a P&L chart tracking total portfolio value over time
- **View a positions table** — ticker, quantity, average cost, current price, unrealized P&L, % change
- **Chat with the AI assistant** — ask about their portfolio, get analysis, and have the AI execute trades and manage the watchlist through natural language
- **Manage the watchlist** — add/remove tickers manually or via the AI chat

### Visual Design

- **Dark theme**: backgrounds around `#0d1117` or `#1a1a2e`, muted gray borders, no pure black
- **Price flash animations**: brief green/red background highlight on price change, fading over ~500ms via CSS transitions
- **Connection status indicator**: a small colored dot (green = connected, yellow = reconnecting, red = disconnected) visible in the header
- **Professional, data-dense layout**: inspired by Bloomberg/trading terminals — every pixel earns its place
- **Responsive but desktop-first**: optimized for wide screens, functional on tablet

### Color Scheme
- Accent Yellow: `#ecad0a`
- Blue Primary: `#209dd7`
- Purple Secondary: `#753991` (submit buttons)

## 3. Architecture Overview

### Single Container, Single Port

```
┌─────────────────────────────────────────────────┐
│  Docker Container (port 8000)                   │
│                                                 │
│  FastAPI (Python/uv)                            │
│  ├── /api/*          REST endpoints             │
│  ├── /api/stream/*   SSE streaming              │
│  └── /*              Static file serving         │
│                      (Next.js export)            │
│                                                 │
│  SQLite database (volume-mounted)               │
│  Background task: market data polling/sim        │
└─────────────────────────────────────────────────┘
```

- **Frontend**: Next.js with TypeScript, built as a static export (`output: 'export'`), served by FastAPI as static files
- **Backend**: FastAPI (Python), managed as a `uv` project
- **Database**: SQLite, single file at `db/finally.db`, volume-mounted for persistence
- **Real-time data**: Server-Sent Events (SSE) — simpler than WebSockets, one-way server→client push, works everywhere
- **AI integration**: LiteLLM → OpenRouter (free model `nvidia/nemotron-3.5-super-vl:free` by default), with structured outputs for trade execution
- **Market data**: Environment-variable driven — simulator by default, real data via Massive API if key provided

### Why These Choices

| Decision | Rationale |
|---|---|
| SSE over WebSockets | One-way push is all we need; simpler, no bidirectional complexity, universal browser support |
| Static Next.js export | Single origin, no CORS issues, one port, one container, simple deployment |
| SQLite over Postgres | No auth = no multi-user = no need for a database server; self-contained, zero config |
| Single Docker container | Students run one command; no docker-compose for production, no service orchestration |
| uv for Python | Fast, modern Python project management; reproducible lockfile; what students should learn |
| Market orders only | Eliminates order book, limit order logic, partial fills — dramatically simpler portfolio math |

---

## 4. Directory Structure

```
finally/
├── frontend/                 # Next.js TypeScript project (static export)
├── backend/                  # FastAPI uv project (Python)
│   └── db/                   # Schema definitions, seed data, migration logic
├── planning/                 # Project-wide documentation for agents
│   ├── PLAN.md               # This document
│   └── ...                   # Additional agent reference docs
├── scripts/
│   ├── start_mac.sh          # Launch Docker container (macOS/Linux)
│   ├── stop_mac.sh           # Stop Docker container (macOS/Linux)
│   ├── start_windows.ps1     # Launch Docker container (Windows PowerShell)
│   └── stop_windows.ps1      # Stop Docker container (Windows PowerShell)
├── test/                     # Playwright E2E tests + docker-compose.test.yml
├── db/                       # Volume mount target (SQLite file lives here at runtime)
│   └── .gitkeep              # Directory exists in repo; finally.db is gitignored
├── Dockerfile                # Multi-stage build (Node → Python)
├── docker-compose.yml        # Optional convenience wrapper
├── .env                      # Environment variables (gitignored, .env.example committed)
└── .gitignore
```

### Key Boundaries

- **`frontend/`** is a self-contained Next.js project. It knows nothing about Python. It talks to the backend via `/api/*` endpoints and `/api/stream/*` SSE endpoints. Internal structure is up to the Frontend Engineer agent.
- **`backend/`** is a self-contained uv project with its own `pyproject.toml`. It owns all server logic including database initialization, schema, seed data, API routes, SSE streaming, market data, and LLM integration. Internal structure is up to the Backend/Market Data agents.
- **`backend/db/`** contains schema SQL definitions and seed logic. The backend lazily initializes the database on first request — creating tables and seeding default data if the SQLite file doesn't exist or is empty.
- **`db/`** at the top level is the runtime volume mount point. The SQLite file (`db/finally.db`) is created here by the backend and persists across container restarts via Docker volume.
- **`planning/`** contains project-wide documentation, including this plan. All agents reference files here as the shared contract.
- **`test/`** contains Playwright E2E tests and supporting infrastructure (e.g., `docker-compose.test.yml`). Unit tests live within `frontend/` and `backend/` respectively, following each framework's conventions.
- **`scripts/`** contains start/stop scripts that wrap Docker commands.

---

## 5. Environment Variables

```bash
# Required: OpenRouter API key for LLM chat functionality
OPENROUTER_API_KEY=your-openrouter-api-key-here

# Optional: LiteLLM model string (defaults to the free model below; see §9)
LLM_MODEL=openrouter/nvidia/nemotron-3.5-super-vl:free

# Optional: model tried once if the primary fails (set empty to disable fallback)
LLM_FALLBACK_MODEL=openrouter/baidu/ernie-5.5-flash-preview:free

# Optional: Massive (Polygon.io) API key for real market data
# If not set, the built-in market simulator is used (recommended for most users)
MASSIVE_API_KEY=

# Optional: Set to "true" for deterministic mock LLM responses (testing)
LLM_MOCK=false

# Optional: SQLite file location (default: <project root>/db/finally.db; /app/db/finally.db in Docker)
DB_PATH=
```

Real secrets live only in `.env` (gitignored). Never paste real keys into this file — it is loaded into every agent's context and is committed to the repo.

### Behavior

- If `MASSIVE_API_KEY` is set and non-empty → backend uses Massive REST API for market data
- If `MASSIVE_API_KEY` is absent or empty → backend uses the built-in market simulator
- If `LLM_MOCK=true` → backend returns deterministic mock LLM responses (for E2E tests)
- The backend reads `.env` from the project root (mounted into the container or read via docker `--env-file`)

---

## 6. Market Data

### Two Implementations, One Interface

Both the simulator and the Massive client implement the same abstract interface. The backend selects which to use based on the environment variable. All downstream code (SSE streaming, price cache, frontend) is agnostic to the source.

### Simulator (Default)

- Generates prices using geometric Brownian motion (GBM) with configurable drift and volatility per ticker
- Updates at ~500ms intervals
- Correlated moves across tickers (e.g., tech stocks move together)
- Occasional random "events" — sudden 2-5% moves on a ticker for drama
- Starts from realistic seed prices (e.g., AAPL ~$190, GOOGL ~$175, etc.)
- Runs as an in-process background task — no external dependencies

### Massive API (Optional)

- REST API polling (not WebSocket) — simpler, works on all tiers
- Polls for the full set of tracked tickers (see "Tracked Tickers" below) on a configurable interval
- Free tier (5 calls/min): poll every 15 seconds
- Paid tiers: poll every 2-15 seconds depending on tier
- Parses REST response into the same format as the simulator

### Shared Price Cache

- A single background task (simulator or Massive poller) writes to an in-memory price cache
- The cache holds the latest price, previous price, and timestamp for each ticker
- SSE streams read from this cache and push updates to connected clients
- This architecture supports future multi-user scenarios without changes to the data layer
- The cache holds no open/previous-close price, so "daily change" is not available from the backend (see §10: the watchlist shows a *session* change instead)

### Tracked Tickers

The market data source tracks the **union of watchlist tickers and tickers with an open position**. This means:

- Removing a ticker from the watchlist while holding it keeps its price feed alive, so the position can still be valued and sold. The ticker leaves the tracked set only when it is neither watched nor held.
- Buying a ticker that is not on the watchlist is allowed only if it already has a cached price (in practice: trades require a tracked ticker; the trade endpoint does not add tickers on its own).
- On startup, the backend seeds the source with the watchlist plus held tickers from the database.

### SSE Streaming

- Endpoint: `GET /api/stream/prices`
- Long-lived SSE connection; client uses native `EventSource` API
- Server pushes price updates for every tracked ticker (watchlist ∪ held positions) at a regular cadence (~500ms)
- Each SSE event contains ticker, price, previous price, timestamp, and change direction
- Client handles reconnection automatically (EventSource has built-in retry)

---

## 7. Database

### SQLite with Lazy Initialization

The backend checks for the SQLite database on startup (or first request). If the file doesn't exist or tables are missing, it creates the schema and seeds default data. This means:

- No separate migration step
- No manual database setup
- Fresh Docker volumes start with a clean, seeded database automatically

### Schema

All tables except `users_profile` include a `user_id` column defaulting to `"default"`. In `users_profile`, the primary key `id` *is* the user id. This is hardcoded for now (single-user) but enables future multi-user support without schema migration.

**users_profile** — User state (cash balance)
- `id` TEXT PRIMARY KEY (default: `"default"`)
- `cash_balance` REAL (default: `10000.0`)
- `created_at` TEXT (ISO timestamp)

**watchlist** — Tickers the user is watching
- `id` TEXT PRIMARY KEY (UUID)
- `user_id` TEXT (default: `"default"`)
- `ticker` TEXT
- `added_at` TEXT (ISO timestamp)
- UNIQUE constraint on `(user_id, ticker)`

**positions** — Current holdings (one row per ticker per user)
- `id` TEXT PRIMARY KEY (UUID)
- `user_id` TEXT (default: `"default"`)
- `ticker` TEXT
- `quantity` REAL (fractional shares supported)
- `avg_cost` REAL
- `updated_at` TEXT (ISO timestamp)
- UNIQUE constraint on `(user_id, ticker)`

**trades** — Trade history (append-only log)
- `id` TEXT PRIMARY KEY (UUID)
- `user_id` TEXT (default: `"default"`)
- `ticker` TEXT
- `side` TEXT (`"buy"` or `"sell"`)
- `quantity` REAL (fractional shares supported)
- `price` REAL
- `executed_at` TEXT (ISO timestamp)

**portfolio_snapshots** — Portfolio value over time (for P&L chart). Recorded every 30 seconds by a background task, and immediately after each trade execution. Snapshots are recorded even when the portfolio is all cash, so the P&L chart has data from first launch; one snapshot is also written at seed time. Retention: once an hour the background task thins snapshots older than 24 hours to one per hour (keeping the last one in each hour). This caps growth at ~2,900 recent rows + 24 rows/day.
- `id` TEXT PRIMARY KEY (UUID)
- `user_id` TEXT (default: `"default"`)
- `total_value` REAL
- `recorded_at` TEXT (ISO timestamp)

**chat_messages** — Conversation history with LLM
- `id` TEXT PRIMARY KEY (UUID)
- `user_id` TEXT (default: `"default"`)
- `role` TEXT (`"user"` or `"assistant"`)
- `content` TEXT
- `actions` TEXT (JSON — trades executed, watchlist changes made; null for user messages)
- `created_at` TEXT (ISO timestamp)

### Default Seed Data

- One user profile: `id="default"`, `cash_balance=10000.0`
- One portfolio snapshot: `total_value=10000.0`
- Ten watchlist entries: AAPL, GOOGL, MSFT, AMZN, TSLA, NVDA, META, JPM, V, NFLX

### Trade Rules

Applied identically to manual trades and LLM-initiated trades:

- `quantity` must be a positive number (fractional allowed); `side` must be `"buy"` or `"sell"`; ticker is uppercased before use
- The fill price is the current cached price; if the ticker has no cached price, the trade is rejected (`NO_PRICE`)
- **Buy**: requires `cash_balance >= quantity × price`. New `avg_cost = (old_qty × old_avg + qty × price) / (old_qty + qty)`
- **Sell**: requires held quantity ≥ requested quantity (compare with a small epsilon, e.g. `1e-9`, to absorb float error). `avg_cost` is unchanged by a sell
- When a sell brings the quantity to ~0, the position row is **deleted**. A later buy starts a fresh position with `avg_cost` = fill price
- Each successful trade: updates cash and position, appends to `trades`, and records a portfolio snapshot — all in one DB transaction
- Ticker format accepted on watchlist add: 1–5 letters, optionally followed by `.` and 1–2 letters (regex `^[A-Z]{1,5}(\.[A-Z]{1,2})?$` after uppercasing). The simulator prices any valid symbol (unknown tickers get a random seed price); with Massive, the ticker is not looked up on add (to save free-tier API calls); a ticker that returns no data stays on the watchlist showing "—" and cannot be traded (`NO_PRICE`) until a price arrives. The user can remove it normally

---

## 8. API Endpoints

### Market Data
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/stream/prices` | SSE stream of live price updates |

### Portfolio
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/portfolio` | Current positions, cash balance, total value, unrealized P&L |
| POST | `/api/portfolio/trade` | Execute a trade: `{ticker, quantity, side}` |
| GET | `/api/portfolio/history` | Portfolio value snapshots over time (for P&L chart) |

### Watchlist
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/watchlist` | Current watchlist tickers with latest prices |
| POST | `/api/watchlist` | Add a ticker: `{ticker}` |
| DELETE | `/api/watchlist/{ticker}` | Remove a ticker |

### Chat
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/chat` | Send a message, receive complete JSON response (message + executed actions) |
| GET | `/api/chat/history` | Recent chat messages (for restoring the chat panel on page load) |

### System
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Health check (for Docker/deployment) |

### API Contract

This is the shared contract between the frontend and backend agents. All bodies are JSON; all timestamps are ISO 8601 UTC strings; all money values are floats in USD.

**Errors** — every non-2xx response uses one shape:

```json
{"error": {"code": "INSUFFICIENT_CASH", "message": "Need $1,900.00, have $500.00"}}
```

| Code | Status | When |
|------|--------|------|
| `VALIDATION_ERROR` | 400 | Bad body: non-positive quantity, bad side, bad ticker format |
| `INSUFFICIENT_CASH` | 400 | Buy costs more than cash balance |
| `INSUFFICIENT_SHARES` | 400 | Sell more than held |
| `NO_PRICE` | 400 | Ticker has no cached price yet |
| `NOT_FOUND` | 404 | DELETE of a ticker not on the watchlist |
| `ALREADY_EXISTS` | 409 | POST of a ticker already on the watchlist |
| `LLM_ERROR` | 502 | LLM call failed or returned unparseable output after one retry |

**`GET /api/portfolio`** → 200
```json
{
  "cash_balance": 8100.0,
  "total_value": 10050.0,
  "unrealized_pnl": 50.0,
  "positions": [
    {"ticker": "AAPL", "quantity": 10, "avg_cost": 190.0, "current_price": 195.0,
     "market_value": 1950.0, "unrealized_pnl": 50.0, "pnl_percent": 2.63}
  ]
}
```
`total_value = cash_balance + Σ market_value`. If a held ticker has no cached price, `avg_cost` is used as `current_price`.

**`POST /api/portfolio/trade`** — body `{"ticker": "AAPL", "quantity": 10, "side": "buy"}` → 200
```json
{"trade": {"id": "…", "ticker": "AAPL", "side": "buy", "quantity": 10, "price": 190.0, "executed_at": "…"},
 "portfolio": { /* same shape as GET /api/portfolio */ }}
```

**`GET /api/portfolio/history`** → 200 — oldest first
```json
{"snapshots": [{"total_value": 10000.0, "recorded_at": "…"}]}
```

**`GET /api/watchlist`** → 200 — `price`/`previous_price` are `null` if not yet cached
```json
{"tickers": [{"ticker": "AAPL", "price": 190.12, "previous_price": 190.05, "added_at": "…"}]}
```

**`POST /api/watchlist`** — body `{"ticker": "PYPL"}` → 201 `{"ticker": "PYPL", "added_at": "…"}`

**`DELETE /api/watchlist/{ticker}`** → 204 (no body)

**`POST /api/chat`** — body `{"message": "Buy 5 AAPL"}` → 200
```json
{
  "message": "Done — bought 5 AAPL at $190.12.",
  "actions": {
    "trades": [{"ticker": "AAPL", "side": "buy", "quantity": 5, "status": "executed", "price": 190.12, "error": null}],
    "watchlist_changes": [{"ticker": "PYPL", "action": "add", "status": "failed", "error": "ALREADY_EXISTS"}]
  }
}
```
`status` is `"executed"` or `"failed"`; on failure `error` holds the error code and `price` is `null`. The same `actions` object is stored in `chat_messages.actions`.

**`GET /api/stream/prices`** — SSE (already implemented in `backend/app/market/stream.py`). Each event's `data` is an object keyed by ticker, holding all tracked tickers:
```json
{"AAPL": {"ticker": "AAPL", "price": 190.12, "previous_price": 190.05, "timestamp": 1731900000.5,
          "change": 0.07, "change_percent": 0.0368, "direction": "up"},
 "MSFT": {"…": "…"}}
```
`direction` is `"up"`, `"down"`, or `"flat"`. `change`/`change_percent` are tick-over-tick. Exception to the ISO rule: `timestamp` here is Unix seconds (float), per `PriceUpdate.to_dict()` in `backend/app/market/models.py`.

**`GET /api/chat/history`** → 200 — last 50 messages, oldest first; `actions` is `null` for user messages
```json
{"messages": [{"id": "…", "role": "user", "content": "Buy 5 AAPL", "actions": null, "created_at": "…"},
              {"id": "…", "role": "assistant", "content": "Done — bought 5 AAPL at $190.12.",
               "actions": { /* same shape as POST /api/chat actions */ }, "created_at": "…"}]}
```

**`GET /api/health`** → 200 `{"status": "ok"}`

---

## 9. LLM Integration

When writing code to make calls to LLMs, Structured Outputs should be used to interpret the results.

There is an OPENROUTER_API_KEY in the .env file in the project root.

### Model

- Default: `openrouter/nvidia/nemotron-3.5-super-vl:free` (LiteLLM model string), overridable via `LLM_MODEL`
- Chosen because it is free, supports OpenRouter `structured_outputs` / `response_format: json_schema`, and answered a schema-constrained trade prompt in ~1s in testing (Nov 2026). Fallback (`LLM_FALLBACK_MODEL`): `openrouter/baidu/ernie-5.5-flash-preview:free` (also free, structured outputs, ~1–2s)
- Call with `response_format` set to a JSON schema (or the Pydantic model) for the schema below; validate the result with Pydantic
- Free models are rate-limited by OpenRouter and can be withdrawn. On a 429, 5xx, timeout (30s), or malformed response, retry once with the fallback model (`LLM_FALLBACK_MODEL`, default `openrouter/baidu/ernie-5.5-flash-preview:free`). If `LLM_FALLBACK_MODEL` is empty, or the fallback also fails, return `LLM_ERROR` (502) — no trades are executed, and the frontend shows the error in the chat panel
- No token-by-token streaming: the response is small and fast, so a loading indicator is sufficient

### How It Works

When the user sends a chat message, the backend:

1. Loads the user's current portfolio context (cash, positions with P&L, watchlist with live prices, total portfolio value)
2. Loads the last 20 messages of conversation history from the `chat_messages` table (oldest first)
3. Constructs a prompt with a system message, portfolio context, conversation history, and the user's new message
4. Calls the LLM via LiteLLM → OpenRouter, requesting structured output
5. Parses the complete structured JSON response
6. Auto-executes any trades or watchlist changes specified in the response, in order, each with the rules in §7 "Trade Rules"
7. If any action failed, the backend appends a short line per failure to the LLM's `message` (e.g. "⚠ Could not buy 500 TSLA: insufficient cash"). This is deterministic and needs no second LLM call; the LLM sees these results on the next turn via the stored history and `actions`
8. Stores the user message and the assistant message (with its `actions` result) in `chat_messages`
9. Returns the response to the frontend in the shape given in §8 "API Contract"

### Structured Output Schema

The LLM is instructed to respond with JSON matching this schema:

```json
{
  "message": "Your conversational response to the user",
  "trades": [
    {"ticker": "AAPL", "side": "buy", "quantity": 10}
  ],
  "watchlist_changes": [
    {"ticker": "PYPL", "action": "add"}
  ]
}
```

- `message` (required): The conversational text shown to the user
- `trades` (optional): Array of trades to auto-execute. Each trade goes through the same validation as manual trades (sufficient cash for buys, sufficient shares for sells)
- `watchlist_changes` (optional): Array of watchlist modifications; `action` is `"add"` or `"remove"`
- In the JSON schema sent to the model, make `trades` and `watchlist_changes` required arrays (empty when unused). Strict-mode structured outputs require every property to be listed as required

### Auto-Execution

Trades specified by the LLM execute automatically — no confirmation dialog. This is a deliberate design choice:
- It's a simulated environment with fake money, so the stakes are zero
- It creates an impressive, fluid demo experience
- It demonstrates agentic AI capabilities — the core theme of the course

If a trade fails validation (e.g., insufficient cash), the backend appends the failure to the assistant message and records it in `actions` with `status: "failed"` (see "How It Works", step 7). The LLM sees the failure in history on the next turn.

### System Prompt Guidance

The LLM should be prompted as "FinAlly, an AI trading assistant" with instructions to:
- Analyze portfolio composition, risk concentration, and P&L
- Suggest trades with reasoning
- Execute trades when the user asks or agrees
- Manage the watchlist proactively
- Be concise and data-driven in responses
- Always respond with valid structured JSON

### LLM Mock Mode

When `LLM_MOCK=true`, the backend returns deterministic mock responses instead of calling OpenRouter. This enables:
- Fast, free, reproducible E2E tests
- Development without an API key
- CI/CD pipelines

The mock is keyword-based on the lowercased user message (first match wins), so E2E tests can rely on it:

| User message contains | Mock response |
|---|---|
| `buy` | `message: "Mock: buying 1 AAPL."`, `trades: [{"ticker": "AAPL", "side": "buy", "quantity": 1}]` |
| `sell` | `message: "Mock: selling 1 AAPL."`, `trades: [{"ticker": "AAPL", "side": "sell", "quantity": 1}]` |
| `add` | `message: "Mock: adding PYPL to your watchlist."`, `watchlist_changes: [{"ticker": "PYPL", "action": "add"}]` |
| `remove` | `message: "Mock: removing PYPL from your watchlist."`, `watchlist_changes: [{"ticker": "PYPL", "action": "remove"}]` |
| anything else | `message: "Mock: I'm FinAlly, your AI trading assistant."`, no actions |

Mock responses go through the same execution, storage and response path as real ones. Only the LLM call is replaced.

---

## 10. Frontend Design

### Layout

The frontend is a single-page application with a dense, terminal-inspired layout. The specific component architecture and layout system is up to the Frontend Engineer, but the UI should include these elements:

- **Watchlist panel** — grid/table of watched tickers with: ticker symbol, current price (flashing green/red on change), session change % (vs. the first price the page received for that ticker since load; the backend has no open/previous-close price), and a sparkline mini-chart (accumulated from SSE since page load)
- **Main chart area** — larger chart for the currently selected ticker, with at minimum price over time. Clicking a ticker in the watchlist selects it here.
- **Portfolio heatmap** — treemap visualization where each rectangle is a position, sized by portfolio weight, colored by P&L (green = profit, red = loss)
- **P&L chart** — line chart showing total portfolio value over time, using data from `portfolio_snapshots`
- **Positions table** — tabular view of all positions: ticker, quantity, avg cost, current price, unrealized P&L, % change
- **Trade bar** — simple input area: ticker field, quantity field, buy button, sell button. Market orders, instant fill.
- **AI chat panel** — docked/collapsible sidebar. Message input, scrolling conversation history (restored on page load from `GET /api/chat/history`), loading indicator while waiting for LLM response. Trade executions and watchlist changes shown inline as confirmations (failed actions shown as warnings).
- **Header** — portfolio total value (updating live), connection status indicator, cash balance. "Live" total value is computed on the frontend as `cash_balance + Σ(quantity × latest SSE price)`, using positions from the last `GET /api/portfolio`. Re-fetch `/api/portfolio` after every trade and every chat response that contains actions

### Technical Notes

- Use `EventSource` for SSE connection to `/api/stream/prices`
- Charting — one library only: **Lightweight Charts** (canvas) for the main price chart and the P&L chart
  - Sparklines: a tiny inline SVG `<polyline>` per watchlist row (no library; dozens of chart instances would be heavy)
  - Heatmap: a small hand-written squarified-treemap layout (~50 lines) rendered as absolutely positioned `<div>`s. Lightweight Charts has no treemap, and this avoids pulling in Recharts just for one component
- Price flash effect: on receiving a new price, briefly apply a CSS class with background color transition, then remove it
- All API calls go to the same origin (`/api/*`) — no CORS configuration needed
- Tailwind CSS for styling with a custom dark theme

---

## 11. Docker & Deployment

### Multi-Stage Dockerfile

```
Stage 1: Node 20 slim
  - Copy frontend/
  - npm install && npm run build (produces static export)

Stage 2: Python 3.12 slim
  - Install uv
  - Copy backend/
  - WORKDIR /app; copy backend/ into /app
  - uv sync --frozen --no-dev (install Python dependencies exactly from uv.lock)
  - Copy frontend build output (frontend/out) into /app/static
  - ENV DB_PATH=/app/db/finally.db
  - Expose port 8000
  - CMD: uv run uvicorn app.main:app --host 0.0.0.0 --port 8000
```

FastAPI serves the static frontend files and all API routes on port 8000. Register all `/api/*` routers **before** mounting `StaticFiles(directory="static", html=True)` at `/`; otherwise the static mount catches API paths. The backend creates the parent directory of `DB_PATH` if it is missing.

### Docker Volume

The SQLite database persists via a named Docker volume:

```bash
docker run -v finally-data:/app/db -p 8000:8000 --env-file .env finally
```

The `db/` directory in the project root maps to `/app/db` in the container. The backend writes `finally.db` to this path.

### Start/Stop Scripts

**`scripts/start_mac.sh`** (macOS/Linux):
- Builds the Docker image if not already built (or if `--build` flag passed)
- Runs the container with the volume mount, port mapping, and `.env` file
- Prints the URL to access the app
- Optionally opens the browser

**`scripts/stop_mac.sh`** (macOS/Linux):
- Stops and removes the running container
- Does NOT remove the volume (data persists)

**`scripts/start_windows.ps1`** / **`scripts/stop_windows.ps1`**: PowerShell equivalents for Windows.

All scripts should be idempotent — safe to run multiple times.

### Optional Cloud Deployment

The container is designed to deploy to AWS App Runner, Render, or any container platform. A Terraform configuration for App Runner may be provided in a `deploy/` directory as a stretch goal, but is not part of the core build.

---

## 12. Testing Strategy

### Unit Tests (within `frontend/` and `backend/`)

**Backend (pytest)**:
- Market data: simulator generates valid prices, GBM math is correct, Massive API response parsing works, both implementations conform to the abstract interface
- Portfolio: trade execution logic, P&L calculations, edge cases (selling more than owned, buying with insufficient cash, selling at a loss)
- LLM: structured output parsing handles all valid schemas, graceful handling of malformed responses, trade validation within chat flow
- API routes: correct status codes, response shapes, error handling

**Frontend (React Testing Library or similar)**:
- Component rendering with mock data
- Price flash animation triggers correctly on price changes
- Watchlist CRUD operations
- Portfolio display calculations
- Chat message rendering and loading state

### E2E Tests (in `test/`)

**Infrastructure**: A separate `docker-compose.test.yml` in `test/` that spins up the app container plus a Playwright container. This keeps browser dependencies out of the production image.

**Environment**: Tests run with `LLM_MOCK=true` by default for speed and determinism.

**Key Scenarios**:
- Fresh start: default watchlist appears, $10k balance shown, prices are streaming
- Add and remove a ticker from the watchlist
- Buy shares: cash decreases, position appears, portfolio updates
- Sell shares: cash increases, position updates or disappears
- Portfolio visualization: heatmap renders with correct colors, P&L chart has data points
- AI chat (mocked): send a message, receive a response, trade execution appears inline
- SSE resilience: use Playwright `context.setOffline(true)`, assert the status dot leaves green (yellow or red); then `setOffline(false)` and assert it returns to green and prices resume updating
- Chat history: send a message, reload the page, verify the conversation is restored

---

## 13. Doc Review (2026-11-18)

Review of this plan via `/doc-review PLAN.md`. All items below have been applied to (or deliberately left out of) the sections above.

### Resolved

| # | Issue | Resolution | Where |
|---|-------|-----------|-------|
| 1 | A real OpenRouter API key was pasted into §5 (and so loaded into every agent's context) | Replaced with a placeholder, plus a warning to keep secrets only in `.env`. **Rotate the exposed key.** | §5 |
| 2 | Cerebras removal left no LLM model specified | Default `openrouter/nvidia/nemotron-3.5-super-vl:free` (free, structured outputs, ~1s); fallback `baidu/ernie-5.5-flash-preview:free`; overridable via `LLM_MODEL` | §3, §5, §9 Model |
| 3 | The LLM writes its message before trades run, so it can't report trade failures | Backend appends failure lines to the message and records `status: "failed"` in `actions` | §9 How It Works, Auto-Execution |
| 4 | "Daily change %" impossible: the cache has no open/previous-close price | Changed to session change % (vs. the first price received since page load) | §6, §10 |
| 5 | Removing a held ticker from the watchlist would stop its price feed | Tracked tickers = watchlist ∪ held positions | §6 Tracked Tickers |
| 6 | No API response contract between the frontend and backend agents | Added request/response shapes, error format, error codes | §8 API Contract |
| 7 | Mock LLM behavior undefined, so E2E tests couldn't rely on it | Keyword-based mock table | §9 LLM Mock Mode |
| 8 | Schema said "all tables include `user_id`", but `users_profile` doesn't | Exception stated | §7 Schema |
| 9 | Trade edge cases unspecified (quantity validation, full sell, avg cost, ticker format) | Trade Rules section added | §7 Trade Rules |
| 10 | `db/finally.db` claimed gitignored but wasn't | Added `db/*.db` (+ journal/WAL files) to `.gitignore` | `.gitignore` |
| 11 | DB path, `uv sync`, and static-mount order ambiguous in Docker | `DB_PATH`, `uv sync --frozen --no-dev`, API routers registered before `StaticFiles` | §5, §11 |
| 12 | "Live" header total value had no defined source | Frontend computes it from positions + SSE prices; re-fetches portfolio after actions | §10 |
| 13 | "Recent" chat history undefined | Last 20 messages | §9 |
| 14 | Recharts listed as canvas-based (it is SVG) | Superseded by simplification 3 below (Lightweight Charts only) | §10 |

### Open Questions — Decided

Each was resolved with the safest choice that keeps everything the original plan asked for. The details are in the sections referenced.

| # | Question | Decision | Where |
|---|----------|----------|-------|
| 1 | Unbounded snapshot growth (~2,880 rows/day) | Keep the 30s cadence; thin snapshots older than 24h to one per hour | §7 portfolio_snapshots |
| 2 | Record snapshots when all cash? | Yes — plus one snapshot at seed time, so the P&L chart has data on first launch (needed by the E2E "P&L chart has data points" scenario) | §7 |
| 3 | Free-model outages / rate limits | Retry once on `LLM_FALLBACK_MODEL`, then `LLM_ERROR`; no trades are executed on failure | §5, §9 Model |
| 4 | Reject unknown tickers with Massive? | No lookup (saves free-tier calls). The ticker stays, shows "—", and can't be traded (`NO_PRICE`) until priced | §7 Trade Rules |
| 5 | How to test SSE resilience | Playwright `context.setOffline(true/false)`, asserting status dot and price resumption | §12 |
| 6 | Restore chat on page load | Added `GET /api/chat/history` (last 50 messages) and an E2E scenario | §8, §10, §12 |

### Simplification Opportunities — Outcome

A simplification was applied only if it removes nothing the original plan required.

| # | Opportunity | Outcome | Reason |
|---|-------------|---------|--------|
| 1 | Drop prices from `GET /api/watchlist` | **Not applied** | Original §8 specifies "watchlist tickers with latest prices"; it also gives the frontend prices before the first SSE event |
| 2 | Record snapshots less often | **Not applied** | Original §7 specifies every 30s; growth is handled by thinning (decision 1) instead |
| 3 | One chart library | **Applied** | Lightweight Charts only (main + P&L charts); SVG sparklines; hand-written treemap. All required visuals remain (§10) |
| 4 | Skip `docker-compose.yml` | **Not applied** | Listed in the original directory structure (§4); it is optional and trivial to keep |
| 5 | Natural primary keys for `positions` / `watchlist` | **Not applied** | Original §7 schema specifies UUID `id` primary keys; the UNIQUE `(user_id, ticker)` constraint already prevents duplicates |
