"""FastAPI application entry point: `uv run uvicorn app.main:app`."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from . import services
from .config import Settings, load_env_file
from .db import Database
from .errors import install_error_handlers
from .market import PriceCache, create_market_data_source, create_stream_router
from .routes import api_router
from .state import AppState

logger = logging.getLogger(__name__)


async def snapshot_loop(state: AppState) -> None:
    """Record a portfolio snapshot every `snapshot_interval` s; thin hourly."""
    loop = asyncio.get_running_loop()
    last_thin = loop.time()
    while True:
        await asyncio.sleep(state.settings.snapshot_interval)
        try:
            with state.db.transaction() as conn:
                services.record_snapshot(conn, state.cache)
                if loop.time() - last_thin >= state.settings.thin_interval:
                    removed = services.thin_snapshots(conn)
                    last_thin = loop.time()
                    if removed:
                        logger.info("Thinned %d old portfolio snapshots", removed)
        except Exception:
            logger.exception("Snapshot task failed")


def _import_litellm() -> None:
    try:
        import litellm  # noqa: F401
    except Exception:  # pragma: no cover
        logger.exception("Failed to import litellm")


def create_app(settings: Settings | None = None) -> FastAPI:
    load_env_file()
    settings = settings or Settings.from_env()
    cache = PriceCache()
    db = Database(settings.db_path)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db.initialize()
        source = create_market_data_source(cache)
        state = AppState(settings=settings, db=db, cache=cache, source=source)
        app.state.finally_state = state
        with db.transaction() as conn:
            tickers = services.tracked_tickers(conn)
            # Thin once at startup too, so long-stopped databases are compacted
            services.thin_snapshots(conn)
        await source.start(tickers)
        if not settings.llm_mock:
            # litellm takes seconds to import; warm it so the first chat is fast
            asyncio.get_running_loop().run_in_executor(None, _import_litellm)
        task =asyncio.create_task(snapshot_loop(state), name="portfolio-snapshots")
        logger.info(
            "FinAlly started: db=%s source=%s llm=%s",
            settings.db_path,
            source.name,
            "mock" if settings.llm_mock else settings.llm_model,
        )
        try:
            yield
        finally:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
            await source.stop()

    app = FastAPI(title="FinAlly", lifespan=lifespan)
    install_error_handlers(app)

    # All /api routes first, then the static frontend at "/".
    app.include_router(api_router)
    app.include_router(create_stream_router(cache))

    if settings.static_dir.is_dir():
        app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="static")
    else:
        logger.info("Static directory %s not found; serving API only", settings.static_dir)

    return app


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
app = create_app()
