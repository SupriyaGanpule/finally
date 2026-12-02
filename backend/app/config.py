"""Application settings, read from the environment (and the project-root .env)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent

DEFAULT_LLM_MODEL = "openrouter/nvidia/nemotron-3.5-super-vl:free"
DEFAULT_LLM_FALLBACK_MODEL = "openrouter/baidu/ernie-5.5-flash-preview:free"


def load_env_file() -> None:
    """Load `<project root>/.env` if present. Real environment variables win."""
    env_file = PROJECT_ROOT / ".env"
    if env_file.is_file():
        load_dotenv(env_file, override=False)


def default_db_path(backend_dir: Path = BACKEND_DIR) -> Path:
    """Where the DB lives when DB_PATH is unset or empty.

    - Repo checkout (backend dir is `<root>/backend`) → `<root>/db/finally.db`
    - Container (backend copied to e.g. /app)         → `/app/db/finally.db`
      (the volume mount), never `/db/finally.db` outside the volume.
    """
    if backend_dir.as_posix() == "/app" or backend_dir.name != "backend":
        return backend_dir / "db" / "finally.db"
    return backend_dir.parent / "db" / "finally.db"


def _env_bool(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    db_path: Path
    static_dir: Path
    llm_mock: bool
    llm_model: str
    llm_fallback_model: str  # "" disables the fallback
    llm_timeout: float = 30.0
    snapshot_interval: float = 30.0
    thin_interval: float = 3600.0

    @classmethod
    def from_env(cls) -> Settings:
        db_path = os.environ.get("DB_PATH", "").strip()
        static_dir = os.environ.get("STATIC_DIR", "").strip()
        fallback = os.environ.get("LLM_FALLBACK_MODEL")
        return cls(
            db_path=Path(db_path) if db_path else default_db_path(),
            static_dir=Path(static_dir) if static_dir else BACKEND_DIR / "static",
            llm_mock=_env_bool("LLM_MOCK"),
            llm_model=os.environ.get("LLM_MODEL", "").strip() or DEFAULT_LLM_MODEL,
            # Unset → default fallback; explicitly empty → no fallback
            llm_fallback_model=(
                DEFAULT_LLM_FALLBACK_MODEL if fallback is None else fallback.strip()
            ),
        )
