# FinAlly — AI Trading Workstation

An AI-powered trading workstation that streams live market data, lets you trade a simulated $10k portfolio, and includes an LLM chat assistant that can analyze positions and execute trades for you. Think Bloomberg terminal with an AI copilot.

Built entirely by coding agents as the capstone project for an agentic AI coding course.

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

## Status

- **Done:** market data subsystem (simulator, Massive client, price cache, SSE stream). See `planning/MARKET_DATA_SUMMARY.md`.
- **In progress:** portfolio/watchlist/chat APIs, frontend, Docker image, start scripts, E2E tests.

## Quick Start

Once the Docker image is in place:

```bash
cp .env.example .env        # then add your OPENROUTER_API_KEY
docker build -t finally .
docker run -v finally-data:/app/db -p 8000:8000 --env-file .env finally
# open http://localhost:8000
```

Backend development:

```bash
cd backend
uv sync --dev
uv run pytest
uv run market_data_demo.py   # terminal demo of the price simulator
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `OPENROUTER_API_KEY` | Yes | OpenRouter key for AI chat |
| `LLM_MODEL` | No | LiteLLM model string (default `openrouter/nvidia/nemotron-3.5-super-vl:free`) |
| `LLM_FALLBACK_MODEL` | No | Model tried once if the primary fails; empty disables fallback |
| `MASSIVE_API_KEY` | No | Real market data; leave empty to use the simulator |
| `LLM_MOCK` | No | `true` for deterministic mock LLM responses (tests) |
| `DB_PATH` | No | SQLite file location (default `db/finally.db`) |

## Project Structure

```
finally/
├── frontend/    # Next.js app (static export)
├── backend/     # FastAPI uv project
├── planning/    # Specs and agent contracts (start with PLAN.md)
├── scripts/     # Start/stop helpers
├── test/        # Playwright E2E tests
└── db/          # SQLite volume mount (runtime)
```

## License

See [LICENSE](LICENSE).
