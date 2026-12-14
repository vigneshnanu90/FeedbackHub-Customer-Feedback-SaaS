"""Settings validation (production secret guard), production app hardening and DB connect args."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import PLACEHOLDER_SECRET_KEYS, Settings, settings
from app.database import build_connect_args
from app.main import create_app

STRONG_KEY = "x" * 48
STRONG_SALT = "a-real-random-salt-value"


def _settings(**overrides: str) -> Settings:
    return Settings(_env_file=None, **overrides)  # type: ignore[call-arg, arg-type]


@pytest.mark.parametrize("key", sorted(PLACEHOLDER_SECRET_KEYS))
def test_production_rejects_placeholder_secret_keys(key: str) -> None:
    with pytest.raises(ValidationError, match="SECRET_KEY"):
        _settings(ENVIRONMENT="production", SECRET_KEY=key, IP_HASH_SALT=STRONG_SALT)


def test_production_rejects_short_secret_key() -> None:
    with pytest.raises(ValidationError, match="SECRET_KEY"):
        _settings(
            ENVIRONMENT="Production", SECRET_KEY="short-but-not-a-placeholder", IP_HASH_SALT=STRONG_SALT
        )


@pytest.mark.parametrize("salt", ["change-me", "change-me-to-a-random-salt", "CHANGE-ME"])
def test_production_rejects_placeholder_salt(salt: str) -> None:
    with pytest.raises(ValidationError, match="IP_HASH_SALT"):
        _settings(ENVIRONMENT="production", SECRET_KEY=STRONG_KEY, IP_HASH_SALT=salt)


def test_production_accepts_strong_secrets() -> None:
    s = _settings(ENVIRONMENT="production", SECRET_KEY=STRONG_KEY, IP_HASH_SALT=STRONG_SALT)
    assert s.is_production


def test_env_example_placeholders_are_rejected() -> None:
    from pathlib import Path

    root = Path(__file__).resolve().parents[2]
    for example in (root / ".env.example", root / "backend" / ".env.example"):
        values = dict(
            line.split("=", 1)
            for line in example.read_text(encoding="utf-8").splitlines()
            if line and not line.startswith("#") and "=" in line
        )
        with pytest.raises(ValidationError):
            _settings(ENVIRONMENT="production", SECRET_KEY=values["SECRET_KEY"], IP_HASH_SALT=STRONG_SALT)
        with pytest.raises(ValidationError):
            _settings(ENVIRONMENT="production", SECRET_KEY=STRONG_KEY, IP_HASH_SALT=values["IP_HASH_SALT"])


def test_development_allows_defaults() -> None:
    s = _settings(ENVIRONMENT="development")
    assert not s.is_production
    assert s.RATE_LIMIT_PUBLIC_SUBMIT == "60/minute"
    assert s.RATE_LIMIT_ANALYZE == "10/minute"


def test_docs_disabled_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    with TestClient(create_app()) as prod:
        assert prod.get("/docs").status_code == 404
        assert prod.get("/redoc").status_code == 404
        assert prod.get("/openapi.json").status_code == 404
        assert prod.get("/health").status_code == 200


def test_docs_enabled_in_development() -> None:
    with TestClient(create_app()) as dev:
        assert dev.get("/openapi.json").status_code == 200


def test_connect_args_per_backend() -> None:
    assert build_connect_args("sqlite:///./x.db") == {"check_same_thread": False}
    assert build_connect_args("postgresql://u:p@h/db") == {"options": "-c timezone=UTC"}
    assert build_connect_args("postgresql+psycopg://u:p@h/db") == {"options": "-c timezone=UTC"}
    assert build_connect_args("mysql://u:p@h/db") == {}
