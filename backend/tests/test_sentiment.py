"""Sentiment analysis service, background task, re-analysis endpoints and the OpenAI analyzer."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.exceptions import NotFoundError
from app.models import AnalysisStatus, Answer, Response, SentimentAnalysis, SentimentLabel, utcnow
from app.rate_limit import limiter
from app.services import sentiment_service
from app.services.sentiment_service import (
    OpenAISentimentAnalyzer,
    SentimentResult,
    analyze_response,
    build_payload,
    get_analyzer,
    run_analysis,
    set_analyzer,
)
from tests.conftest import AuthUser, FailingAnalyzer, FakeAnalyzer, qid, set_sentiment


def _analysis(db: Session, response_id: int) -> SentimentAnalysis:
    db.expire_all()
    row = db.scalar(select(SentimentAnalysis).where(SentimentAnalysis.response_id == response_id))
    assert row is not None
    return row


def _load_response(db: Session, response_id: int) -> Response:
    response = db.scalar(
        select(Response)
        .where(Response.id == response_id)
        .options(selectinload(Response.answers).selectinload(Answer.question))
    )
    assert response is not None
    return response


# --------------------------------------------------------------------------- submit → background analysis


def test_submit_completed_with_fake_analyzer(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session, fake_analyzer: FakeAnalyzer
) -> None:
    rid = submit_ok(form, [
        {"question_id": qid(form, "rating"), "value_number": 4},
        {"question_id": qid(form, "nps"), "value_number": 9},
        {"question_id": qid(form, "long_text"), "value_text": "Lovely staff"},
        {"question_id": qid(form, "single_choice"), "value_text": "Online"},
        {"question_id": qid(form, "multiple_choice"), "value_choices": ["Food", "Drinks"]},
    ])  # fmt: skip
    row = _analysis(db, rid)
    assert row.status == AnalysisStatus.completed
    assert row.label == SentimentLabel.positive
    assert row.score == pytest.approx(0.8)
    assert row.confidence == pytest.approx(0.9)
    assert row.topics == ["service"]
    assert row.summary == "Happy customer."
    assert row.model == "fake-model"
    assert row.error is None
    assert row.analyzed_at is not None
    assert fake_analyzer.payloads == [
        "Rating: 4/5\nNPS: 9/10\nTell us more: Lovely staff\nVisit type: Online\nWhat did you buy: Food, Drinks"  # noqa: E501
    ]


def test_submit_failed_analyzer(form: dict[str, Any], submit_ok: Callable[..., int], db: Session) -> None:
    set_analyzer(FailingAnalyzer())
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 1}])
    row = _analysis(db, rid)
    assert row.status == AnalysisStatus.failed
    assert row.error == "AI service error"  # generic category; details stay in the server log
    assert row.label is None and row.analyzed_at is None and row.topics == []


def test_submit_invalid_analyzer_output_fails(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session
) -> None:
    set_analyzer(FakeAnalyzer(result={"label": "ecstatic", "score": 0.5, "confidence": 0.5}))
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    row = _analysis(db, rid)
    assert row.status == AnalysisStatus.failed
    assert row.error == "Invalid AI response"


def test_dict_result_is_validated(form: dict[str, Any], submit_ok: Callable[..., int], db: Session) -> None:
    analyzer = FakeAnalyzer(
        result={"label": "Negative", "score": -3, "confidence": 2, "topics": ["Wait Time"]}
    )
    analyzer.model = ""  # falls back to the class name
    set_analyzer(analyzer)
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 1}])
    row = _analysis(db, rid)
    assert row.status == AnalysisStatus.completed
    assert row.label == SentimentLabel.negative
    assert row.score == -1.0 and row.confidence == 1.0
    assert row.topics == ["wait time"]
    assert row.summary is None
    assert row.model == "FakeAnalyzer"


def test_skipped_when_openai_not_configured(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 3}])
    row = _analysis(db, rid)
    assert row.status == AnalysisStatus.skipped
    assert row.error == "OpenAI not configured"


def test_skipped_when_nothing_to_analyze(
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
    fake_analyzer: FakeAnalyzer,
    form_factory: Callable[..., dict[str, Any]],
) -> None:
    f = form_factory(questions=[{"type": "single_choice", "label": "Pick", "choices": ["a", "b"]}])
    rid = submit_ok(f, [{"question_id": f["questions"][0]["id"], "value_text": "a"}])
    row = _analysis(db, rid)
    assert row.status == AnalysisStatus.skipped
    assert row.error == "No text or score to analyze"
    assert fake_analyzer.payloads == []


def test_run_analysis_unknown_response_logged(db: Session, caplog: pytest.LogCaptureFixture) -> None:
    run_analysis(424242)  # unknown response: logged, not raised
    assert "disappeared" in caplog.text


def test_run_analysis_swallows_errors(
    db: Session, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _boom(_db: Session, _rid: int) -> SentimentAnalysis:
        raise RuntimeError("boom")

    monkeypatch.setattr(sentiment_service, "analyze_response", _boom)
    run_analysis(1)
    assert "crashed" in caplog.text


def test_analyze_response_unknown_raises(db: Session) -> None:
    with pytest.raises(NotFoundError):
        analyze_response(db, 999)


def test_analyze_response_creates_missing_row(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session, fake_analyzer: FakeAnalyzer
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    db.execute(delete(SentimentAnalysis).where(SentimentAnalysis.response_id == rid))
    db.commit()
    result = analyze_response(db, rid)
    assert result.status == AnalysisStatus.completed
    assert result.response_id == rid


# --------------------------------------------------------------------------- build_payload


def test_build_payload_none_without_signal(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session
) -> None:
    rid = submit_ok(form, [
        {"question_id": qid(form, "rating"), "value_number": 2},
        {"question_id": qid(form, "short_text"), "value_text": "Berlin"},
    ])  # fmt: skip
    response = _load_response(db, rid)
    assert build_payload(response) == "Rating: 2/5\nYour city: Berlin"

    choice_only = SimpleNamespace(answers=[a for a in response.answers if a.question.type == "single_choice"])
    assert build_payload(choice_only) is None  # type: ignore[arg-type]


def test_build_payload_truncated(form: dict[str, Any], submit_ok: Callable[..., int], db: Session) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 2},
                           {"question_id": qid(form, "long_text"), "value_text": "x" * 5000}])  # fmt: skip
    response = _load_response(db, rid)
    long_q = next(a.question for a in response.answers if a.question.type == "long_text")
    response.answers.append(Answer(question=long_q, value_text="y" * 5000))
    payload = build_payload(response)
    assert payload is not None and len(payload) == sentiment_service.MAX_PAYLOAD_CHARS
    db.rollback()


# --------------------------------------------------------------------------- SentimentResult normalization


def test_sentiment_result_normalization() -> None:
    result = SentimentResult.model_validate(
        {
            "label": " POSITIVE ",
            "score": 1.7,
            "confidence": -0.2,
            "topics": ["  Wait   Time ", "wait time", 3, "", "x" * 60, "a", "b", "c", "d"],
            "summary": "  " + "s" * 400,
        }
    )
    assert result.label == "positive"
    assert result.score == 1.0
    assert result.confidence == 0.0
    assert result.topics == ["wait time", "x" * 40, "a", "b", "c"]
    assert len(result.summary) == 300


def test_sentiment_result_defaults_and_errors() -> None:
    result = SentimentResult.model_validate({"label": "neutral", "score": 0, "confidence": 0.5, "topics": None,  # noqa: E501
                                             "summary": None})  # fmt: skip
    assert result.topics == [] and result.summary == ""
    with pytest.raises(ValidationError):
        SentimentResult.model_validate({"label": "great", "score": 0, "confidence": 0})
    with pytest.raises(ValidationError):
        SentimentResult.model_validate({"label": "neutral", "score": "high", "confidence": 0})
    with pytest.raises(ValidationError):
        SentimentResult.model_validate({"label": "neutral", "score": 0, "confidence": 0, "topics": "x"})
    with pytest.raises(ValidationError):
        SentimentResult.model_validate({"label": "neutral", "score": True, "confidence": [1]})


# --------------------------------------------------------------------------- analyzer selection


def test_get_analyzer_selection(monkeypatch: pytest.MonkeyPatch) -> None:
    assert get_analyzer() is None  # no key
    fake = FakeAnalyzer()
    set_analyzer(fake)
    assert get_analyzer() is fake
    set_analyzer(None)

    created: list[Any] = []

    class _StubOpenAI:
        def __init__(self, **kwargs: Any) -> None:
            created.append(kwargs)

    import openai

    monkeypatch.setattr(openai, "OpenAI", _StubOpenAI)
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test")
    first = get_analyzer()
    assert isinstance(first, OpenAISentimentAnalyzer)
    assert get_analyzer() is first  # cached
    assert created == [{"api_key": "sk-test", "timeout": settings.OPENAI_TIMEOUT_SECONDS, "max_retries": 1}]


# ------------------------------------------------------------------- OpenAISentimentAnalyzer (no network)


class _FakeCompletions:
    def __init__(self, content: str | None) -> None:
        self.content = content
        self.calls: list[dict[str, Any]] = []

    def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        message = SimpleNamespace(content=self.content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])


def _analyzer_with(content: str | None) -> tuple[OpenAISentimentAnalyzer, _FakeCompletions]:
    analyzer = OpenAISentimentAnalyzer(api_key="sk-test", model="gpt-test")
    completions = _FakeCompletions(content)
    analyzer.client = SimpleNamespace(chat=SimpleNamespace(completions=completions))  # type: ignore[assignment]
    return analyzer, completions


def test_openai_analyzer_success() -> None:
    content = json.dumps(
        {
            "label": "negative",
            "score": -0.6,
            "confidence": 0.8,
            "topics": ["Pricing"],
            "summary": "Too pricey.",
        }
    )
    analyzer, completions = _analyzer_with(content)
    result = analyzer.analyze("Rating: 1/5")
    assert result == SentimentResult(
        label="negative", score=-0.6, confidence=0.8, topics=["pricing"], summary="Too pricey."
    )
    call = completions.calls[0]
    assert call["model"] == "gpt-test"
    assert call["response_format"] == {"type": "json_object"}
    assert call["temperature"] == 0
    assert [m["role"] for m in call["messages"]] == ["system", "user"]
    assert "Rating: 1/5" in call["messages"][1]["content"]


def test_openai_analyzer_empty_content() -> None:
    analyzer, _ = _analyzer_with(None)
    with pytest.raises(ValueError, match="empty"):
        analyzer.analyze("x")


def test_openai_analyzer_invalid_json() -> None:
    analyzer, _ = _analyzer_with("not json")
    with pytest.raises(ValueError):
        analyzer.analyze("x")


def test_openai_analyzer_failure_recorded(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session
) -> None:
    analyzer, _ = _analyzer_with('{"label": "positive"}')  # missing score/confidence
    set_analyzer(analyzer)
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    assert _analysis(db, rid).status == AnalysisStatus.failed


# --------------------------------------------------------------------------- re-analysis endpoints


def test_reanalyze_endpoint(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    assert _analysis(db, rid).status == AnalysisStatus.skipped

    fake = FakeAnalyzer()
    set_analyzer(fake)
    res = client.post(f"/api/v1/responses/{rid}/analyze", headers=auth_headers)
    assert res.status_code == 202
    body = res.json()
    assert body["status"] == "pending"
    assert body["label"] is None and body["topics"] == [] and body["error"] is None
    # the background task then completed it
    assert _analysis(db, rid).status == AnalysisStatus.completed
    assert len(fake.payloads) == 1


def test_reanalyze_creates_missing_analysis(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
    fake_analyzer: FakeAnalyzer,
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    db.execute(delete(SentimentAnalysis).where(SentimentAnalysis.response_id == rid))
    db.commit()
    res = client.post(f"/api/v1/responses/{rid}/analyze", headers=auth_headers)
    assert res.status_code == 202
    assert _analysis(db, rid).status == AnalysisStatus.completed


def test_reanalyze_ownership(
    client: TestClient,
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    other_user: AuthUser,
    auth_headers: dict[str, str],
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    assert client.post(f"/api/v1/responses/{rid}/analyze", headers=other_user.headers).status_code == 404
    assert client.post("/api/v1/responses/99999/analyze", headers=auth_headers).status_code == 404
    assert client.post(f"/api/v1/responses/{rid}/analyze").status_code == 401


def test_analyze_pending_requeues_pending_failed_and_missing(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
) -> None:
    r = qid(form, "rating")
    ids = [submit_ok(form, [{"question_id": r, "value_number": v}]) for v in (1, 2, 3, 4, 5, 5)]
    set_sentiment(db, ids[0], status="pending", created_at=utcnow() - timedelta(minutes=10))  # stale
    set_sentiment(db, ids[5], status="pending")  # fresh: presumably still running
    set_sentiment(db, ids[1], status="failed", error="x")
    set_sentiment(db, ids[2], status="completed", label="neutral", score=0.0)
    # ids[3] stays skipped
    db.execute(delete(SentimentAnalysis).where(SentimentAnalysis.response_id == ids[4]))
    db.commit()

    fake = FakeAnalyzer()
    set_analyzer(fake)
    res = client.post(f"/api/v1/forms/{form['id']}/analyze-pending", headers=auth_headers)
    assert res.status_code == 202
    assert res.json() == {"queued": 3}
    assert len(fake.payloads) == 3
    for rid in (ids[0], ids[1], ids[4]):
        assert _analysis(db, rid).status == AnalysisStatus.completed
    assert _analysis(db, ids[2]).label == SentimentLabel.neutral  # untouched
    assert _analysis(db, ids[3]).status == AnalysisStatus.skipped
    assert _analysis(db, ids[5]).status == AnalysisStatus.pending  # fresh pending left alone


def test_analyze_pending_nothing_to_do(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]
) -> None:
    res = client.post(f"/api/v1/forms/{form['id']}/analyze-pending", headers=auth_headers)
    assert res.status_code == 202 and res.json() == {"queued": 0}


def test_analyze_pending_ownership(client: TestClient, form: dict[str, Any], other_user: AuthUser) -> None:
    assert (
        client.post(f"/api/v1/forms/{form['id']}/analyze-pending", headers=other_user.headers).status_code
        == 404
    )


# --------------------------------------------------------------------------- robustness fixes


def test_classify_error_categories() -> None:
    import httpx
    import openai

    request = httpx.Request("POST", "https://api.openai.com/v1/chat/completions")
    assert sentiment_service.classify_error(openai.APITimeoutError(request=request)) == "AI service timeout"
    assert sentiment_service.classify_error(TimeoutError()) == "AI service timeout"
    assert sentiment_service.classify_error(openai.APIConnectionError(request=request)) == "AI service error"
    assert sentiment_service.classify_error(json.JSONDecodeError("bad", "x", 0)) == "Invalid AI response"
    assert sentiment_service.classify_error(ValueError("empty")) == "Invalid AI response"
    assert sentiment_service.classify_error(RuntimeError("secret detail sk-abc")) == "AI service error"


def test_failed_error_does_not_leak_exception_text(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session, caplog: pytest.LogCaptureFixture
) -> None:
    class _LeakyAnalyzer:
        def analyze(self, payload: str) -> SentimentResult:
            raise RuntimeError("Incorrect API key provided: sk-live-123")

    set_analyzer(_LeakyAnalyzer())
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 1}])
    row = _analysis(db, rid)
    assert row.error == "AI service error"
    assert "sk-live-123" in caplog.text  # full detail logged server-side only


def test_analyzer_runs_outside_transaction(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session, session_factory: Any
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    db.execute(delete(SentimentAnalysis).where(SentimentAnalysis.response_id == rid))
    db.commit()
    work = session_factory()
    seen: dict[str, Any] = {}

    class _ProbeAnalyzer(FakeAnalyzer):
        def analyze(self, payload: str) -> Any:
            seen["in_transaction"] = work.in_transaction()
            # the newly created row was committed before the call, so another session sees it
            other = session_factory()
            seen["row_visible"] = (
                other.scalar(select(SentimentAnalysis.id).where(SentimentAnalysis.response_id == rid))
                is not None
            )
            other.close()
            return super().analyze(payload)

    set_analyzer(_ProbeAnalyzer())
    try:
        result = analyze_response(work, rid)
    finally:
        work.close()
    assert seen == {"in_transaction": False, "row_visible": True}
    assert result.status == AnalysisStatus.completed


def test_analyze_response_row_deleted_during_call(
    form: dict[str, Any], submit_ok: Callable[..., int], db: Session, session_factory: Any
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])

    class _DeletingAnalyzer(FakeAnalyzer):
        def analyze(self, payload: str) -> Any:
            other = session_factory()
            other.execute(delete(Response).where(Response.id == rid))
            other.commit()
            other.close()
            return super().analyze(payload)

    set_analyzer(_DeletingAnalyzer())
    work = session_factory()
    try:
        with pytest.raises(NotFoundError):
            analyze_response(work, rid)
    finally:
        work.close()


def test_reanalyze_sets_queued_at(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    monkeypatch.setattr(sentiment_service, "run_analysis", lambda _rid: None)
    assert client.post(f"/api/v1/responses/{rid}/analyze", headers=auth_headers).status_code == 202
    row = _analysis(db, rid)
    assert row.status == AnalysisStatus.pending and row.queued_at is not None
    # a freshly re-queued row is not picked up again by analyze-pending
    res = client.post(f"/api/v1/forms/{form['id']}/analyze-pending", headers=auth_headers)
    assert res.json() == {"queued": 0}


def test_analyze_pending_caps_at_limit(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    r = qid(form, "rating")
    ids = [submit_ok(form, [{"question_id": r, "value_number": 3}]) for _ in range(4)]
    set_sentiment(db, ids[0], status="failed")
    set_sentiment(db, ids[1], status="failed")
    db.execute(delete(SentimentAnalysis).where(SentimentAnalysis.response_id.in_(ids[2:])))
    db.commit()
    monkeypatch.setattr(sentiment_service, "MAX_REQUEUE_PER_CALL", 3)
    monkeypatch.setattr(sentiment_service, "run_analysis", lambda _rid: None)
    queued = sentiment_service.queue_pending_for_form(db, form["id"], limit=3)
    assert queued == ids[:3]
    queued_again = sentiment_service.queue_pending_for_form(db, form["id"], limit=3)
    assert queued_again == [ids[3]]  # the rest is picked up on the next call


def test_analyze_endpoints_rate_limited(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    monkeypatch.setattr(sentiment_service, "run_analysis", lambda _rid: None)
    monkeypatch.setattr(settings, "RATE_LIMIT_ANALYZE", "2/minute")
    limiter.enabled = True
    limiter.reset()
    codes = [
        client.post(f"/api/v1/responses/{rid}/analyze", headers=auth_headers).status_code for _ in range(3)
    ]
    assert codes == [202, 202, 429]
    codes = [
        client.post(f"/api/v1/forms/{form['id']}/analyze-pending", headers=auth_headers).status_code
        for _ in range(3)
    ]
    assert codes == [202, 202, 429]
    assert type(settings).model_fields["RATE_LIMIT_ANALYZE"].default == "10/minute"
