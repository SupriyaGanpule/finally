# FinAlly — AI Trading Workstation

An AI-powered trading workstation that streams live market data, lets you trade a simulated $10k portfolio, and includes an LLM chat assistant that can analyze positions and execute trades for you. Think Bloomberg terminal with an AI copilot.

Built entirely by coding agents as the capstone project for an agentic AI coding course. The full spec is [`planning/PLAN.md`](planning/PLAN.md).

## Features

- Live price streaming over SSE, with green/red flash animations and sparklines
- Simulated portfolio: market orders, instant fills, fractional shares
- Portfolio heatmap, P&L chart and positions table
- AI chat assistant that analyzes your holdings and auto-executes trades and watchlist changes
- Dark, data-dense terminal UI

## Architecture

One Docker container on port 8000:

| Layer | Tech |
|---|---|
| Frontend | Next.js + TypeScript (static export), Tailwind, Lightweight Charts |
| Backend | FastAPI (Python, `uv`), SSE streaming |
| Database | SQLite, created and seeded on first run |
| AI | LiteLLM → OpenRouter, structured outputs |
| Market data | Built-in GBM simulator (default) or Massive/Polygon.io API |

## Quick Start

Requires Docker. First create your `.env`:

```bash
cp .env.example .env        # then set OPENROUTER_API_KEY (not needed with LLM_MOCK=true)
```

### With the start scripts (recommended)

macOS / Linux:

```bash
./scripts/start_mac.sh            # builds the image on first run, starts, opens the browser
./scripts/start_mac.sh --build    # force a rebuild (e.g. after pulling changes)
./scripts/start_mac.sh --no-open  # don't open the browser
./scripts/stop_mac.sh             # stop and remove the container (data is kept)
```

Windows (PowerShell):

```powershell
.\scripts\start_windows.ps1          # add -Build to force a rebuild, -NoOpen to skip the browser
.\scripts\stop_windows.ps1
```

If PowerShell blocks the script, run it with `powershell -ExecutionPolicy Bypass -File .\scripts\start_windows.ps1`.

Then open <http://localhost:8000>.

### With Docker directly

```bash
docker build -t finally .
docker run -d --name finally -v finally-data:/app/db -p 8000:8000 --env-file .env finally
```

or `docker compose up --build`.

Data (the SQLite file `finally.db`) lives in the `finally-data` Docker volume and survives restarts. To start over: stop the app, then `docker volume rm finally-data`.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `OPENROUTER_API_KEY` | Yes (unless `LLM_MOCK=true`) | OpenRouter key for AI chat |
| `LLM_MODEL` | No | LiteLLM model string (default `openrouter/nvidia/nemotron-3.5-super-vl:free`) |
| `LLM_FALLBACK_MODEL` | No | Model tried once if the primary fails (default `openrouter/baidu/ernie-5.5-flash-preview:free`); empty disables fallback |
| `MASSIVE_API_KEY` | No | Real market data; leave empty to use the simulator |
| `LLM_MOCK` | No | `true` for deterministic mock LLM responses (tests, no API key) |
| `DB_PATH` | No | SQLite file location (default `<project root>/db/finally.db`; the image sets `/app/db/finally.db`). Leave it unset in `.env` when using Docker |
| `MASSIVE_POLL_INTERVAL` | No | Seconds between Massive polls (default 15; keep ≥ 12 on the free tier) |
| `MARKET_SIM_INTERVAL` | No | Simulator tick period in seconds (default 0.5) |
| `MARKET_SIM_SEED` | No | Seed for deterministic simulator prices |

Keep real keys in `.env` only — it is gitignored and excluded from the Docker build context.

## Development

Run the backend and frontend separately while developing.

Backend (FastAPI, Python 3.12, [uv](https://docs.astral.sh/uv/)):

```bash
cd backend
uv sync                     # installs runtime + dev group
uv run uvicorn app.main:app --reload --port 8000
uv run market_data_demo.py   # terminal demo of the price simulator
```

Frontend (Next.js, Node 20):

```bash
cd frontend
npm install
npm run dev      # dev server; API calls go to /api/* on the same origin
npm run build    # static export to frontend/out/
```

To serve a local frontend build from the backend, build the frontend and point the backend at it with `STATIC_DIR=../frontend/out` (or copy `frontend/out` to `backend/static`).

## Testing

### Unit tests

```bash
cd backend && uv run pytest        # backend (pytest)
cd frontend && npm test                        # frontend (Vitest + React Testing Library)
```

### End-to-end tests (Playwright)

The E2E suite lives in `test/` and expects the app to run with `LLM_MOCK=true` and a fresh database.

All in Docker (app + Playwright container, throwaway DB):

```bash
docker compose -f test/docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from playwright
docker compose -f test/docker-compose.test.yml down
```

Locally against a running app (default `BASE_URL=http://localhost:8000`):

```bash
docker run -d --rm --name finally-e2e -p 8000:8000 -e LLM_MOCK=true finally   # fresh DB, mock LLM
cd test
npm install
npx playwright install chromium
npx playwright test                    # or: BASE_URL=http://localhost:8001 npx playwright test
npx playwright show-report             # HTML report after a run
docker rm -f finally-e2e
```

Specs run serially in file order and share one database; each spec sets up the state it needs, so they also tolerate a re-used DB, but a fresh one is recommended.

## Project Structure

```
finally/
├── frontend/    # Next.js app (static export)
├── backend/     # FastAPI uv project
├── planning/    # Specs and agent contracts (start with PLAN.md)
├── scripts/     # Start/stop helpers (macOS/Linux + Windows)
├── test/        # Playwright E2E tests + docker-compose.test.yml
├── db/          # SQLite volume mount (runtime)
├── Dockerfile   # Multi-stage build (Node 20 → Python 3.12)
└── docker-compose.yml
```

## License

See [LICENSE](LICENSE).
