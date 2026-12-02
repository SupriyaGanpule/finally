"""DB path defaults: empty DB_PATH must still land on the volume in Docker."""

from __future__ import annotations

from pathlib import Path, PurePosixPath

import pytest

from app.config import BACKEND_DIR, PROJECT_ROOT, Settings, default_db_path


def test_default_in_container():
    assert default_db_path(PurePosixPath("/app")) == PurePosixPath("/app/db/finally.db")


def test_default_in_repo_checkout():
    repo = PurePosixPath("/home/me/finally/backend")
    assert default_db_path(repo) == PurePosixPath("/home/me/finally/db/finally.db")


@pytest.mark.parametrize("value", [None, "", "   "])
def test_unset_or_empty_env_uses_default(monkeypatch, value):
    if value is None:
        monkeypatch.delenv("DB_PATH", raising=False)
    else:
        monkeypatch.setenv("DB_PATH", value)
    assert Settings.from_env().db_path == default_db_path()
    # This test runs from the repo checkout
    assert BACKEND_DIR.name == "backend"
    assert default_db_path() == PROJECT_ROOT / "db" / "finally.db"


def test_explicit_env_wins(monkeypatch, tmp_path):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "x.db"))
    assert Settings.from_env().db_path == Path(tmp_path / "x.db")
