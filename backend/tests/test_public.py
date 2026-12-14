"""Public form fetch and response submission (no auth)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.security import hash_ip
from app.config import settings
from app.models import AnalysisStatus, Answer, Response, ResponseSource, SentimentAnalysis
from app.rate_limit import limiter
from app.routers.public import client_ip
from tests.conftest import qid

API = "/api/v1/public/forms"


def _close(client: TestClient, form: dict[str, Any], headers: dict[str, str]) -> None:
    client.patch(f"/api/v1/forms/{form['id']}/status", json={"is_active": False}, headers=headers)


# --------------------------------------------------------------------------- GET


def test_get_public_form(client: TestClient, form: dict[str, Any]) -> None:
    res = client.get(f"{API}/{form['slug']}")
    assert res.status_code == 200
    body = res.json()
    assert set(body) == {"slug", "title", "description", "logo_url", "thank_you_message", "questions"}
    assert body["slug"] == form["slug"]
    assert body["title"] == form["title"]
    assert body["questions"] == form["questions"]


def test_get_public_form_unknown(client: TestClient) -> None:
    assert client.get(f"{API}/nope").status_code == 404


def test_get_public_form_closed(
    client: TestClient, form: dict[str, Any], auth_headers: dict[str, str]
) -> None:
    _close(client, form, auth_headers)
    res = client.get(f"{API}/{form['slug']}")
    assert res.status_code == 410
    assert res.json()["detail"] == "This form is no longer accepting responses"


# --------------------------------------------------------------------------- submit happy paths


def test_submit_all_types(
    client: TestClient, form: dict[str, Any], submit: Callable[..., Any], db: Session
) -> None:
    answers = [
        {"question_id": qid(form, "rating"), "value_number": 4},
        {"question_id": qid(form, "nps"), "value_number": 0},
        {"question_id": qid(form, "short_text"), "value_text": "  Paris  "},
        {"question_id": qid(form, "long_text"), "value_text": "Lovely staff"},
        {"question_id": qid(form, "single_choice"), "value_text": "In store"},
        {"question_id": qid(form, "multiple_choice"), "value_choices": ["Food", "Merch", "Food"]},
    ]
    res = submit(
        form,
        answers,
        respondent_name="  Jane  ",
        respondent_email="jane@example.com",
        headers={"user-agent": "pytest-agent"},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["thank_you_message"] == "Thanks for your feedback!"

    response = db.get(Response, body["id"])
    assert response is not None
    assert response.respondent_name == "Jane"
    assert response.respondent_email == "jane@example.com"
    assert response.source == ResponseSource.link
    assert response.user_agent == "pytest-agent"
    stored = {a.question_id: a for a in db.scalars(select(Answer).where(Answer.response_id == body["id"]))}
    assert len(stored) == 6
    assert stored[qid(form, "nps")].value_number == 0
    assert stored[qid(form, "short_text")].value_text == "Paris"
    assert stored[qid(form, "multiple_choice")].value_choices == ["Food", "Merch"]  # de-duplicated
    sentiment = db.scalar(select(SentimentAnalysis).where(SentimentAnalysis.response_id == body["id"]))
    assert sentiment is not None
    # No analyzer configured: the background task ran and marked it skipped.
    assert sentiment.status == AnalysisStatus.skipped
    assert sentiment.error == "OpenAI not configured"


def test_submit_creates_pending_analysis_before_background_task(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import sentiment_service

    queued: list[int] = []
    monkeypatch.setattr(sentiment_service, "run_analysis", lambda rid: queued.append(rid))
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    assert queued == [rid]
    sentiment = db.scalar(select(SentimentAnalysis).where(SentimentAnalysis.response_id == rid))
    assert sentiment is not None and sentiment.status == AnalysisStatus.pending


@pytest.mark.parametrize(("src", "expected"), [("qr", "qr"), ("QR", "qr"), ("email", "link"), (None, "link")])
def test_submit_source(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session, src: str | None, expected: str
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}], src=src)
    response = db.get(Response, rid)
    assert response is not None and response.source == ResponseSource(expected)


def test_submit_stores_ip_hash_not_raw_ip(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session
) -> None:
    rid = submit_ok(
        form,
        [{"question_id": qid(form, "rating"), "value_number": 5}],
        headers={"x-forwarded-for": "203.0.113.7, 10.0.0.1"},
    )
    response = db.get(Response, rid)
    assert response is not None
    # A raw X-Forwarded-For header is not trusted: the socket peer is hashed instead.
    assert response.ip_hash == hash_ip("testclient")
    assert response.ip_hash != hash_ip("203.0.113.7")
    assert len(response.ip_hash or "") == 64
    assert "testclient" not in (response.ip_hash or "")


def test_submit_without_forwarded_header_hashes_peer(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    response = db.get(Response, rid)
    assert response is not None and response.ip_hash == hash_ip("testclient")


def test_client_ip_helper() -> None:
    class _Req:
        def __init__(self, headers: dict[str, str], client: Any) -> None:
            self.headers = headers
            self.client = client

    class _Peer:
        host = "9.9.9.9"

    assert client_ip(_Req({"x-forwarded-for": "1.1.1.1"}, _Peer())) == "9.9.9.9"  # type: ignore[arg-type]
    assert client_ip(_Req({}, _Peer())) == "9.9.9.9"  # type: ignore[arg-type]
    assert client_ip(_Req({}, None)) is None  # type: ignore[arg-type]


def test_submit_truncates_user_agent(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session
) -> None:
    rid = submit_ok(
        form, [{"question_id": qid(form, "rating"), "value_number": 5}], headers={"user-agent": "A" * 1000}
    )
    response = db.get(Response, rid)
    assert response is not None and response.user_agent == "A" * 300


def test_empty_optional_answers_dropped(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session
) -> None:
    rid = submit_ok(
        form,
        [
            {"question_id": qid(form, "rating"), "value_number": 2},
            {"question_id": qid(form, "nps"), "value_number": None},
            {"question_id": qid(form, "short_text"), "value_text": "   "},
            {"question_id": qid(form, "single_choice"), "value_text": ""},
            {"question_id": qid(form, "multiple_choice"), "value_choices": [" ", ""]},
        ],
        respondent_name=" ",
        respondent_email="",
    )
    answers = db.scalars(select(Answer).where(Answer.response_id == rid)).all()
    assert [a.question_id for a in answers] == [qid(form, "rating")]
    response = db.get(Response, rid)
    assert response is not None and response.respondent_name is None and response.respondent_email is None


def test_submit_returns_custom_thank_you(
    form_factory: Callable[..., dict[str, Any]], submit: Callable[..., Any]
) -> None:
    f = form_factory(thank_you_message="Merci!", questions=[{"type": "short_text", "label": "Q"}])
    res = submit(f, [{"question_id": f["questions"][0]["id"], "value_text": "hi"}])
    assert res.json()["thank_you_message"] == "Merci!"


def test_rating_respects_custom_scale(
    form_factory: Callable[..., dict[str, Any]], submit: Callable[..., Any]
) -> None:
    f = form_factory(questions=[{"type": "rating", "label": "R10", "scale_max": 10}])
    q = f["questions"][0]["id"]
    assert submit(f, [{"question_id": q, "value_number": 10}]).status_code == 201
    assert submit(f, [{"question_id": q, "value_number": 11}]).status_code == 422


# --------------------------------------------------------------------------- submit 422 rules


@pytest.mark.parametrize(
    ("qtype", "answer", "fragment"),
    [
        ("rating", {"value_number": 0}, "between 1 and 5"),
        ("rating", {"value_number": 6}, "between 1 and 5"),
        ("nps", {"value_number": -1}, "between 0 and 10"),
        ("nps", {"value_number": 11}, "between 0 and 10"),
        ("short_text", {"value_text": "x" * 501}, "at most 500"),
        ("long_text", {"value_text": "x" * 5001}, "at most 5000"),
        ("single_choice", {"value_text": "Nope"}, "one of the available options"),
        ("multiple_choice", {"value_choices": ["Food", "Nope"]}, "invalid option"),
    ],
)
def test_submit_answer_validation(
    form: dict[str, Any],
    submit: Callable[..., Any],
    qtype: str,
    answer: dict[str, Any],
    fragment: str,
    db: Session,
) -> None:
    answers = [{"question_id": qid(form, "rating"), "value_number": 3}] if qtype != "rating" else []
    answers.append({"question_id": qid(form, qtype), **answer})
    res = submit(form, answers)
    assert res.status_code == 422
    detail = res.json()["detail"]
    assert isinstance(detail, str)
    assert fragment in detail
    label = next(q["label"] for q in form["questions"] if q["type"] == qtype)
    assert label in detail
    assert db.scalars(select(Response)).first() is None  # nothing stored


def test_text_limits_at_boundary_accepted(form: dict[str, Any], submit: Callable[..., Any]) -> None:
    res = submit(
        form,
        [
            {"question_id": qid(form, "rating"), "value_number": 1},
            {"question_id": qid(form, "short_text"), "value_text": "x" * 500},
            {"question_id": qid(form, "long_text"), "value_text": "y" * 5000},
        ],
    )
    assert res.status_code == 201


def test_required_question_missing(form: dict[str, Any], submit: Callable[..., Any]) -> None:
    res = submit(form, [{"question_id": qid(form, "short_text"), "value_text": "hi"}])
    assert res.status_code == 422
    assert res.json()["detail"] == "'Overall rating' is required"


def test_required_question_empty_value(form: dict[str, Any], submit: Callable[..., Any]) -> None:
    res = submit(form, [{"question_id": qid(form, "rating"), "value_number": None}])
    assert res.status_code == 422
    assert "required" in res.json()["detail"]


def test_required_text_whitespace_only(
    form_factory: Callable[..., dict[str, Any]], submit: Callable[..., Any]
) -> None:
    f = form_factory(questions=[{"type": "long_text", "label": "Why", "is_required": True}])
    res = submit(f, [{"question_id": f["questions"][0]["id"], "value_text": "   "}])
    assert res.status_code == 422


def test_unknown_question_id(form: dict[str, Any], submit: Callable[..., Any]) -> None:
    res = submit(
        form,
        [{"question_id": qid(form, "rating"), "value_number": 3}, {"question_id": 99999, "value_text": "x"}],
    )
    assert res.status_code == 422
    assert "Unknown question" in res.json()["detail"]


def test_question_from_another_form_rejected(
    form_factory: Callable[..., dict[str, Any]], submit: Callable[..., Any]
) -> None:
    a, b = form_factory(), form_factory()
    res = submit(
        a,
        [
            {"question_id": qid(a, "rating"), "value_number": 3},
            {"question_id": qid(b, "short_text"), "value_text": "x"},
        ],
    )
    assert res.status_code == 422


def test_duplicate_question_id(form: dict[str, Any], submit: Callable[..., Any]) -> None:
    q = qid(form, "rating")
    res = submit(form, [{"question_id": q, "value_number": 3}, {"question_id": q, "value_number": 4}])
    assert res.status_code == 422
    assert "Duplicate" in res.json()["detail"]


def test_invalid_respondent_email(form: dict[str, Any], submit: Callable[..., Any]) -> None:
    res = submit(
        form, [{"question_id": qid(form, "rating"), "value_number": 3}], respondent_email="not-an-email"
    )
    assert res.status_code == 422


def test_submit_unknown_slug(client: TestClient) -> None:
    assert client.post(f"{API}/nope/responses", json={"answers": []}).status_code == 404


def test_submit_closed_form(
    client: TestClient, form: dict[str, Any], auth_headers: dict[str, str], submit: Callable[..., Any]
) -> None:
    _close(client, form, auth_headers)
    res = submit(form, [{"question_id": qid(form, "rating"), "value_number": 3}])
    assert res.status_code == 410


# --------------------------------------------------------------------------- rate limit


def test_public_submit_rate_limited_on_eleventh(
    form: dict[str, Any], submit: Callable[..., Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "RATE_LIMIT_PUBLIC_SUBMIT", "10/minute")
    limiter.enabled = True
    limiter.reset()
    answers = [{"question_id": qid(form, "rating"), "value_number": 4}]
    statuses = [submit(form, answers).status_code for _ in range(11)]
    assert statuses[:10] == [201] * 10
    assert statuses[10] == 429


def test_public_submit_default_limit_allows_shared_wifi_bursts(
    form: dict[str, Any], submit: Callable[..., Any]
) -> None:
    assert settings.RATE_LIMIT_PUBLIC_SUBMIT == "60/minute"
    limiter.enabled = True
    limiter.reset()
    answers = [{"question_id": qid(form, "rating"), "value_number": 4}]
    assert all(submit(form, answers).status_code == 201 for _ in range(15))


def test_spoofed_forwarded_for_does_not_bypass_rate_limit(
    form: dict[str, Any], submit: Callable[..., Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "RATE_LIMIT_PUBLIC_SUBMIT", "3/minute")
    limiter.enabled = True
    limiter.reset()
    answers = [{"question_id": qid(form, "rating"), "value_number": 4}]
    statuses = [
        submit(form, answers, headers={"x-forwarded-for": f"198.51.100.{i}"}).status_code for i in range(4)
    ]
    assert statuses == [201, 201, 201, 429]
