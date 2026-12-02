"""Shared application state (stored on app.state.finally_state)."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field

from .config import Settings
from .db import Database
from .market import MarketDataSource, PriceCache


@dataclass
class AppState:
    settings: Settings
    db: Database
    cache: PriceCache
    source: MarketDataSource
    # Serializes mutations (trades / watchlist edits) together with the
    # tracked-ticker sync that follows them.
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
