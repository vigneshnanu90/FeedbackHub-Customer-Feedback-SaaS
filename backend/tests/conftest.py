"""Shared pytest fixtures for the FeedbackHub API.

Environment variables are set *before* the app is imported so the module-level engine/limiter
pick up test-friendly values. Every test gets a fresh in-memory SQLite database (StaticPool),
and ``app.database.SessionLocal`` is patched so background sentiment tasks hit the same DB.
"""

from __future__ import annotations

import os

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["OPENAI_API_KEY"] = ""
os.environ["GOOGLE_CLIENT_ID"] = ""
os.environ["GOOGLE_CLIENT_SECRET"] = ""
os.environ["FRONTEND_URL"] = "http://localhost:5173"
os.environ["IP_HASH_SALT"] = "test-salt"

from collections.abc import Callable, Generator, Iterator  # noqa: E402
from dataclasses import dataclass, field  # noqa: E402
from datetime import UTC, datetime  # noqa: E402
from typing import Any  # noqa: E402

import bcrypt  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, event, update  # noqa: E402
from sqlalchemy.engine import Engine  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app import database  # noqa: E402
from app.config import settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Response, SentimentAnalysis  # noqa: E402
from app.rate_limit import limiter  # noqa: E402
from app.services import sentiment_service  # noqa: E402
from app.services.sentiment_service import SentimentResult  # noqa: E402

# bcrypt's default cost (12) makes every registration ~250ms; cost 4 keeps the suite fast.
_real_gensalt = bcrypt.gensalt


@pytest.fixture(autouse=True, scope="session")
def _fast_bcrypt() -> Iterator[None]:
    bcrypt.gensalt = lambda rounds=4, prefix=b"2b": _real_gensalt(4, prefix)  # type: ignore[assignment]
    yield
    bcrypt.gensalt = _real_gensalt  # type: ignore[assignment]


def _make_engine() -> Engine:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_connection: Any, _record: Any) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    return engine


@pytest.fixture
def engine() -> Iterator[Engine]:
    """A fresh in-memory database with all tables, per test."""
    eng = _make_engine()
    Base.metadata.create_all(bind=eng)
    yield eng
    Base.metadata.drop_all(bind=eng)
    eng.dispose()


@pytest.fixture
def session_factory(engine: Engine, monkeypatch: pytest.MonkeyPatch) -> sessionmaker[Session]:
    """Test sessionmaker; also patched in as ``app.database.SessionLocal`` for background tasks."""
    factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    monkeypatch.setattr(database, "SessionLocal", factory)
    return factory


@pytest.fixture
def db(session_factory: sessionmaker[Session]) -> Iterator[Session]:
    """A session for direct DB assertions/setup inside tests."""
    session = session_factory()
    yield session
    session.close()


@pytest.fixture(autouse=True)
def _isolated_settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Deterministic settings + no analyzer override + limiter disabled for every test."""
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "")
    monkeypatch.setattr(settings, "FRONTEND_URL", "http://localhost:5173")
    monkeypatch.setattr(settings, "IP_HASH_SALT", "test-salt")
    monkeypatch.setattr(sentiment_service, "_default_analyzer", None)
    previous = limiter.enabled
    limiter.enabled = False
    sentiment_service.set_analyzer(None)
    yield
    sentiment_service.set_analyzer(None)
    limiter.enabled = previous
    limiter.reset()


@pytest.fixture
def client(session_factory: sessionmaker[Session]) -> Iterator[TestClient]:
    """TestClient whose ``get_db`` yields sessions bound to the per-test database."""

    def _override_get_db() -> Generator[Session, None, None]:
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


# --------------------------------------------------------------------------- users


@dataclass
class AuthUser:
    """A registered user plus its tokens and ready-made auth headers."""

    id: int
    email: str
    password: str
    access_token: str
    refresh_token: str
    headers: dict[str, str] = field(default_factory=dict)


@pytest.fixture
def user_factory(client: TestClient) -> Callable[..., AuthUser]:
    """Register users through the API. ``user_factory(email=..., password=...)``."""
    counter = {"n": 0}

    def _make(email: str | None = None, password: str = "password123", **extra: Any) -> AuthUser:
        counter["n"] += 1
        email = email or f"user{counter['n']}@example.com"
        res = client.post("/api/v1/auth/register", json={"email": email, "password": password, **extra})
        assert res.status_code == 201, res.text
        tokens = res.json()
        headers = {"Authorization": f"Bearer {tokens['access_token']}"}
        me = client.get("/api/v1/auth/me", headers=headers).json()
        return AuthUser(
            id=me["id"],
            email=me["email"],
            password=password,
            access_token=tokens["access_token"],
            refresh_token=tokens["refresh_token"],
            headers=headers,
        )

    return _make


@pytest.fixture
def user(user_factory: Callable[..., AuthUser]) -> AuthUser:
    return user_factory(email="owner@example.com")


@pytest.fixture
def auth_headers(user: AuthUser) -> dict[str, str]:
    return user.headers


@pytest.fixture
def other_user(user_factory: Callable[..., AuthUser]) -> AuthUser:
    return user_factory(email="intruder@example.com")


# --------------------------------------------------------------------------- forms & responses


def all_types_questions() -> list[dict[str, Any]]:
    """One question of every type, in a fixed order."""
    return [
        {"type": "rating", "label": "Overall rating", "is_required": True, "scale_max": 5},
        {"type": "nps", "label": "Recommend us?", "is_required": False},
        {"type": "short_text", "label": "Your city"},
        {"type": "long_text", "label": "Tell us more"},
        {"type": "single_choice", "label": "Visit type", "choices": ["Online", "In store"]},
        {"type": "multiple_choice", "label": "What did you buy", "choices": ["Food", "Drinks", "Merch"]},
    ]


@pytest.fixture
def form_factory(client: TestClient, auth_headers: dict[str, str]) -> Callable[..., dict[str, Any]]:
    """Create forms via ``POST /forms``; returns the FormOut JSON."""

    def _make(
        headers: dict[str, str] | None = None,
        questions: list[dict[str, Any]] | None = None,
        **fields: Any,
    ) -> dict[str, Any]:
        body = {
            "title": "Customer survey",
            "description": "How did we do?",
            "questions": questions if questions is not None else all_types_questions(),
            **fields,
        }
        res = client.post("/api/v1/forms", json=body, headers=headers or auth_headers)
        assert res.status_code == 201, res.text
        return res.json()

    return _make


@pytest.fixture
def form(form_factory: Callable[..., dict[str, Any]]) -> dict[str, Any]:
    return form_factory()


def qid(form: dict[str, Any], qtype: str) -> int:
    """Id of the first question of ``qtype`` in a FormOut payload."""
    return next(q["id"] for q in form["questions"] if q["type"] == qtype)


@pytest.fixture
def submit(client: TestClient) -> Callable[..., Any]:
    """POST a public submission. ``submit(form, answers, src=None, **body)`` → httpx Response."""

    def _submit(
        form: dict[str, Any],
        answers: list[dict[str, Any]],
        src: str | None = None,
        headers: dict[str, str] | None = None,
        **body: Any,
    ) -> Any:
        params = {"src": src} if src else None
        return client.post(
            f"/api/v1/public/forms/{form['slug']}/responses",
            json={"answers": answers, **body},
            params=params,
            headers=headers,
        )

    return _submit


@pytest.fixture
def submit_ok(submit: Callable[..., Any]) -> Callable[..., int]:
    """Submit and assert 201; returns the new response id."""

    def _submit(form: dict[str, Any], answers: list[dict[str, Any]], **kw: Any) -> int:
        res = submit(form, answers, **kw)
        assert res.status_code == 201, res.text
        return int(res.json()["id"])

    return _submit


def set_submitted_at(db: Session, response_id: int, when: datetime) -> None:
    """Back-date a response (tests that need deterministic dates)."""
    db.execute(update(Response).where(Response.id == response_id).values(submitted_at=when))
    db.commit()


def set_sentiment(db: Session, response_id: int, **values: Any) -> None:
    """Overwrite a response's SentimentAnalysis columns directly."""
    db.execute(update(SentimentAnalysis).where(SentimentAnalysis.response_id == response_id).values(**values))
    db.commit()


def utc(year: int, month: int, day: int, hour: int = 12) -> datetime:
    return datetime(year, month, day, hour, tzinfo=UTC)


# --------------------------------------------------------------------------- analyzers


class FakeAnalyzer:
    """Deterministic analyzer that records the payloads it receives."""

    model = "fake-model"

    def __init__(self, result: SentimentResult | dict[str, Any] | None = None) -> None:
        self.result = result or SentimentResult(
            label="positive", score=0.8, confidence=0.9, topics=["service"], summary="Happy customer."
        )
        self.payloads: list[str] = []

    def analyze(self, payload: str) -> Any:
        self.payloads.append(payload)
        return self.result


class FailingAnalyzer:
    """Analyzer that always raises."""

    def analyze(self, payload: str) -> SentimentResult:
        raise RuntimeError("upstream exploded")


@pytest.fixture
def fake_analyzer() -> Iterator[FakeAnalyzer]:
    analyzer = FakeAnalyzer()
    sentiment_service.set_analyzer(analyzer)
    yield analyzer
    sentiment_service.set_analyzer(None)
