"""Dashboard analytics: overview math, trends, sentiment counts, topics, per-question stats, sources."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.services.analytics_service import _as_date, _round_half_away
from tests.conftest import AuthUser, qid, set_sentiment, set_submitted_at, utc

API = "/api/v1/analytics"
RANGE = {"date_from": "2026-01-01", "date_to": "2026-01-31"}


def _get(client: TestClient, path: str, headers: dict[str, str], **params: Any) -> Any:
    res = client.get(f"{API}/{path}", params=params, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


@pytest.fixture
def backdated_submit(submit_ok: Callable[..., int], db: Session) -> Callable[..., int]:
    """Submit then move ``submitted_at`` to ``when`` (default 2026-01-10 12:00 UTC)."""

    def _submit(
        form: dict[str, Any], answers: list[dict[str, Any]], when: datetime | None = None, **kw: Any
    ) -> int:
        rid = submit_ok(form, answers, **kw)
        set_submitted_at(db, rid, when or utc(2026, 1, 10))
        return rid

    return _submit


# --------------------------------------------------------------------------- overview


def test_overview_nps_math(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r, n = qid(form, "rating"), qid(form, "nps")
    for score in (9, 10, 9, 7, 3):  # 3 promoters, 1 passive, 1 detractor
        backdated_submit(
            form, [{"question_id": r, "value_number": 5}, {"question_id": n, "value_number": score}]
        )
    body = _get(client, "overview", auth_headers, **RANGE)
    assert body["nps"] == 40
    assert body["total_responses"] == 5


def test_overview_nps_negative_and_none(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r, n = qid(form, "rating"), qid(form, "nps")
    assert _get(client, "overview", auth_headers, **RANGE)["nps"] is None
    for score in (0, 6, 8):
        backdated_submit(
            form, [{"question_id": r, "value_number": 5}, {"question_id": n, "value_number": score}]
        )
    assert _get(client, "overview", auth_headers, **RANGE)["nps"] == -67  # round(-66.67)


def test_round_half_away_from_zero() -> None:
    assert _round_half_away(40.5) == 41
    assert _round_half_away(-40.5) == -41
    assert _round_half_away(33.3) == 33
    assert _round_half_away(0.0) == 0


def test_overview_avg_rating_normalized_across_scales(
    client: TestClient,
    auth_headers: dict[str, str],
    form_factory: Callable[..., dict[str, Any]],
    backdated_submit: Callable[..., int],
) -> None:
    five = form_factory(questions=[{"type": "rating", "label": "R5", "scale_max": 5}])
    ten = form_factory(questions=[{"type": "rating", "label": "R10", "scale_max": 10}])
    backdated_submit(five, [{"question_id": five["questions"][0]["id"], "value_number": 4}])  # 4.0
    backdated_submit(ten, [{"question_id": ten["questions"][0]["id"], "value_number": 5}])  # 2.5
    backdated_submit(ten, [{"question_id": ten["questions"][0]["id"], "value_number": 7}])  # 3.5
    body = _get(client, "overview", auth_headers, **RANGE)
    assert body["avg_rating"] == pytest.approx(3.33)
    # per-form scope
    assert _get(client, "overview", auth_headers, form_id=ten["id"], **RANGE)["avg_rating"] == 3.0


def test_overview_sentiment_percentages(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
    db: Session,
) -> None:
    r = qid(form, "rating")
    ids = [backdated_submit(form, [{"question_id": r, "value_number": 3}]) for _ in range(5)]
    set_sentiment(db, ids[0], status="completed", label="positive", score=0.5)
    set_sentiment(db, ids[1], status="completed", label="positive", score=0.7)
    set_sentiment(db, ids[2], status="completed", label="neutral", score=0.0)
    set_sentiment(db, ids[3], status="failed")
    # ids[4] skipped
    body = _get(client, "overview", auth_headers, **RANGE)
    assert body["analyzed_count"] == 3
    assert body["positive_pct"] == 66.7
    assert body["neutral_pct"] == 33.3
    assert body["negative_pct"] == 0.0
    assert body["avg_rating"] == 3.0


def test_overview_empty_defaults(client: TestClient, auth_headers: dict[str, str]) -> None:
    body = _get(client, "overview", auth_headers)
    today = datetime.now(UTC).date()
    assert body == {
        "total_responses": 0,
        "avg_rating": None,
        "nps": None,
        "positive_pct": 0.0,
        "neutral_pct": 0.0,
        "negative_pct": 0.0,
        "analyzed_count": 0,
        "date_from": (today - timedelta(days=29)).isoformat(),
        "date_to": today.isoformat(),
    }


def test_default_range_includes_todays_live_submission(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], submit_ok: Callable[..., int]
) -> None:
    """A response stored with the DB's server-side timestamp is inside the default window."""
    submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 4}])
    assert _get(client, "overview", auth_headers)["total_responses"] == 1
    today = datetime.now(UTC).date().isoformat()
    assert _get(client, "overview", auth_headers, date_from=today, date_to=today)["total_responses"] == 1


def test_overview_date_filters_inclusive(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r = qid(form, "rating")
    backdated_submit(form, [{"question_id": r, "value_number": 1}], when=utc(2026, 1, 1, 0))
    backdated_submit(form, [{"question_id": r, "value_number": 2}], when=utc(2026, 1, 15, 23))
    backdated_submit(form, [{"question_id": r, "value_number": 3}], when=utc(2026, 1, 16, 1))
    body = _get(client, "overview", auth_headers, date_from="2026-01-01", date_to="2026-01-15")
    assert body["total_responses"] == 2
    assert body["date_from"] == "2026-01-01" and body["date_to"] == "2026-01-15"
    only_to = _get(client, "overview", auth_headers, date_to="2026-01-20")
    assert only_to["date_from"] == "2025-12-22"  # 30-day window ending at date_to


def test_inverted_dates_400(client: TestClient, auth_headers: dict[str, str]) -> None:
    for path in ("overview", "trends", "sentiment", "topics", "sources"):
        res = client.get(
            f"{API}/{path}", params={"date_from": "2026-02-01", "date_to": "2026-01-01"}, headers=auth_headers
        )
        assert res.status_code == 400, path
        assert res.json()["code"] == "BAD_REQUEST"


def test_form_id_must_be_owned(client: TestClient, form: dict[str, Any], other_user: AuthUser) -> None:
    for path in ("overview", "trends", "sentiment", "topics", "sources"):
        res = client.get(f"{API}/{path}", params={"form_id": form["id"]}, headers=other_user.headers)
        assert res.status_code == 404, path
    assert (
        client.get(f"{API}/overview", params={"form_id": 999999}, headers=other_user.headers).status_code
        == 404
    )


def test_analytics_requires_auth(client: TestClient) -> None:
    assert client.get(f"{API}/overview").status_code == 401


def test_scoped_to_current_user(
    client: TestClient,
    form_factory: Callable[..., dict[str, Any]],
    backdated_submit: Callable[..., int],
    user: AuthUser,
    other_user: AuthUser,
) -> None:
    mine = form_factory()
    theirs = form_factory(headers=other_user.headers)
    backdated_submit(mine, [{"question_id": qid(mine, "rating"), "value_number": 5}])
    backdated_submit(theirs, [{"question_id": qid(theirs, "rating"), "value_number": 1}])
    backdated_submit(theirs, [{"question_id": qid(theirs, "rating"), "value_number": 1}])
    assert _get(client, "overview", user.headers, **RANGE)["total_responses"] == 1
    assert _get(client, "overview", other_user.headers, **RANGE)["total_responses"] == 2


def test_form_filter(
    client: TestClient,
    auth_headers: dict[str, str],
    form_factory: Callable[..., dict[str, Any]],
    backdated_submit: Callable[..., int],
) -> None:
    a, b = form_factory(), form_factory()
    backdated_submit(a, [{"question_id": qid(a, "rating"), "value_number": 5}])
    backdated_submit(b, [{"question_id": qid(b, "rating"), "value_number": 5}], src="qr")
    assert _get(client, "overview", auth_headers, form_id=a["id"], **RANGE)["total_responses"] == 1
    assert _get(client, "sources", auth_headers, form_id=b["id"], **RANGE) == {"link": 0, "qr": 1}


# --------------------------------------------------------------------------- trends


def test_trends_day_zero_fill(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
    db: Session,
) -> None:
    r = qid(form, "rating")
    a = backdated_submit(form, [{"question_id": r, "value_number": 5}], when=utc(2026, 1, 5, 8))
    b = backdated_submit(form, [{"question_id": r, "value_number": 2}], when=utc(2026, 1, 5, 20))
    backdated_submit(form, [{"question_id": r, "value_number": 3}], when=utc(2026, 1, 7))
    backdated_submit(form, [{"question_id": r, "value_number": 3}], when=utc(2026, 1, 20))  # out of range
    set_sentiment(db, a, status="completed", label="positive", score=0.5)
    set_sentiment(db, b, status="completed", label="neutral", score=-0.1)

    body = _get(client, "trends", auth_headers, date_from="2026-01-05", date_to="2026-01-11")
    assert body["interval"] == "day"
    points = body["points"]
    assert [p["date"] for p in points] == [f"2026-01-{d:02d}" for d in range(5, 12)]
    assert [p["responses"] for p in points] == [2, 0, 1, 0, 0, 0, 0]
    assert points[0]["avg_score"] == pytest.approx(0.2)
    assert points[1]["avg_score"] is None
    assert points[2]["avg_score"] is None  # no completed analysis that day


def test_trends_week_monday_rollup(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
    db: Session,
) -> None:
    r = qid(form, "rating")
    x = backdated_submit(
        form, [{"question_id": r, "value_number": 5}], when=utc(2026, 1, 1)
    )  # Thu → wk 12-29
    y = backdated_submit(
        form, [{"question_id": r, "value_number": 5}], when=utc(2026, 1, 5)
    )  # Mon → wk 01-05
    z = backdated_submit(
        form, [{"question_id": r, "value_number": 5}], when=utc(2026, 1, 11)
    )  # Sun → wk 01-05
    set_sentiment(db, x, status="completed", label="positive", score=1.0)
    set_sentiment(db, y, status="completed", label="positive", score=0.4)
    set_sentiment(db, z, status="completed", label="negative", score=-0.2)

    body = _get(client, "trends", auth_headers, interval="week", date_from="2026-01-01", date_to="2026-01-14")
    assert body["interval"] == "week"
    assert body["points"] == [
        {"date": "2025-12-29", "responses": 1, "avg_score": 1.0},
        {"date": "2026-01-05", "responses": 2, "avg_score": 0.1},
        {"date": "2026-01-12", "responses": 0, "avg_score": None},
    ]
    for p in body["points"]:
        assert date.fromisoformat(p["date"]).weekday() == 0


def test_trends_default_range_has_30_points(client: TestClient, auth_headers: dict[str, str]) -> None:
    body = _get(client, "trends", auth_headers)
    assert len(body["points"]) == 30
    assert body["points"][-1]["date"] == datetime.now(UTC).date().isoformat()
    assert all(p["responses"] == 0 for p in body["points"])


def test_trends_invalid_interval_and_huge_range(client: TestClient, auth_headers: dict[str, str]) -> None:
    assert client.get(f"{API}/trends", params={"interval": "month"}, headers=auth_headers).status_code == 422
    res = client.get(
        f"{API}/trends", params={"date_from": "2000-01-01", "date_to": "2026-01-01"}, headers=auth_headers
    )
    assert res.status_code == 400


def test_as_date_normalization() -> None:
    assert _as_date("2026-01-05") == date(2026, 1, 5)
    assert _as_date(date(2026, 1, 5)) == date(2026, 1, 5)
    assert _as_date(datetime(2026, 1, 5, 13, 0)) == date(2026, 1, 5)


# --------------------------------------------------------------------------- sentiment / topics / sources


def test_sentiment_counts(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
    db: Session,
) -> None:
    r = qid(form, "rating")
    ids = [backdated_submit(form, [{"question_id": r, "value_number": 3}]) for _ in range(7)]
    set_sentiment(db, ids[0], status="completed", label="positive", score=0.5)
    set_sentiment(db, ids[1], status="completed", label="negative", score=-0.5)
    set_sentiment(db, ids[2], status="completed", label="negative", score=-0.6)
    set_sentiment(db, ids[3], status="completed", label="neutral", score=0.0)
    set_sentiment(db, ids[4], status="pending")
    set_sentiment(db, ids[5], status="failed")
    # ids[6] skipped
    assert _get(client, "sentiment", auth_headers, **RANGE) == {
        "positive": 1, "neutral": 1, "negative": 2, "pending": 1, "failed": 1, "skipped": 1,
    }  # fmt: skip


def test_topics(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
    db: Session,
) -> None:
    r = qid(form, "rating")
    ids = [backdated_submit(form, [{"question_id": r, "value_number": 3}]) for _ in range(4)]
    set_sentiment(
        db, ids[0], status="completed", label="positive", score=0.5, topics=["staff", "price", "Staff"]
    )
    set_sentiment(db, ids[1], status="completed", label="negative", score=-0.5, topics=["price", "wait time"])
    set_sentiment(db, ids[2], status="completed", label="neutral", score=0.0, topics=["price"])
    set_sentiment(db, ids[3], status="failed", topics=["ignored"])

    body = _get(client, "topics", auth_headers, **RANGE)
    assert body["items"] == [
        {"topic": "price", "count": 3, "positive": 1, "neutral": 1, "negative": 1},
        {"topic": "staff", "count": 1, "positive": 1, "neutral": 0, "negative": 0},
        {"topic": "wait time", "count": 1, "positive": 0, "neutral": 0, "negative": 1},
    ]
    limited = _get(client, "topics", auth_headers, limit=1, **RANGE)
    assert [i["topic"] for i in limited["items"]] == ["price"]
    for bad in (0, 51):
        assert client.get(f"{API}/topics", params={"limit": bad}, headers=auth_headers).status_code == 422


def test_sources(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r = qid(form, "rating")
    assert _get(client, "sources", auth_headers, **RANGE) == {"link": 0, "qr": 0}
    backdated_submit(form, [{"question_id": r, "value_number": 3}], src="qr")
    backdated_submit(form, [{"question_id": r, "value_number": 3}], src="qr")
    backdated_submit(form, [{"question_id": r, "value_number": 3}])
    assert _get(client, "sources", auth_headers, **RANGE) == {"link": 1, "qr": 2}


# --------------------------------------------------------------------------- per-question stats


def test_question_stats_rating(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r = qid(form, "rating")
    for v in (5, 5, 2):
        backdated_submit(form, [{"question_id": r, "value_number": v}])
    body = _get(client, f"questions/{r}", auth_headers, **RANGE)
    assert body["question_id"] == r and body["form_id"] == form["id"]
    assert body["type"] == "rating" and body["label"] == "Overall rating"
    assert body["total_answers"] == 3
    assert body["distribution"] == [
        {"value": "1", "count": 0}, {"value": "2", "count": 1}, {"value": "3", "count": 0},
        {"value": "4", "count": 0}, {"value": "5", "count": 2},
    ]  # fmt: skip
    assert body["recent_text"] == []


def test_question_stats_nps(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r, n = qid(form, "rating"), qid(form, "nps")
    for v in (0, 10, 10):
        backdated_submit(form, [{"question_id": r, "value_number": 3}, {"question_id": n, "value_number": v}])
    body = _get(client, f"questions/{n}", auth_headers, **RANGE)
    assert [d["value"] for d in body["distribution"]] == [str(i) for i in range(11)]
    counts = {d["value"]: d["count"] for d in body["distribution"]}
    assert counts["0"] == 1 and counts["10"] == 2 and sum(counts.values()) == 3


def test_question_stats_choices(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r, s, m = qid(form, "rating"), qid(form, "single_choice"), qid(form, "multiple_choice")
    backdated_submit(form, [{"question_id": r, "value_number": 3}, {"question_id": s, "value_text": "Online"},
                            {"question_id": m, "value_choices": ["Food", "Drinks"]}])  # fmt: skip
    backdated_submit(form, [{"question_id": r, "value_number": 3}, {"question_id": s, "value_text": "Online"},
                            {"question_id": m, "value_choices": ["Food"]}])  # fmt: skip
    single = _get(client, f"questions/{s}", auth_headers, **RANGE)
    assert single["distribution"] == [{"value": "Online", "count": 2}, {"value": "In store", "count": 0}]
    assert single["total_answers"] == 2
    multi = _get(client, f"questions/{m}", auth_headers, **RANGE)
    assert multi["distribution"] == [
        {"value": "Food", "count": 2}, {"value": "Drinks", "count": 1}, {"value": "Merch", "count": 0},
    ]  # fmt: skip
    assert multi["total_answers"] == 2


def test_question_stats_keeps_removed_choice_values(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r, s = qid(form, "rating"), qid(form, "single_choice")
    backdated_submit(
        form, [{"question_id": r, "value_number": 3}, {"question_id": s, "value_text": "In store"}]
    )
    questions = [
        {k: q[k] for k in ("id", "type", "label", "is_required", "choices", "scale_max")}
        for q in form["questions"]
    ]
    next(q for q in questions if q["id"] == s)["choices"] = ["Online", "Phone"]
    assert client.put(f"/api/v1/forms/{form['id']}", json={"title": "T", "questions": questions},
                      headers=auth_headers).status_code == 200  # fmt: skip
    body = _get(client, f"questions/{s}", auth_headers, **RANGE)
    assert body["distribution"] == [
        {"value": "Online", "count": 0}, {"value": "Phone", "count": 0}, {"value": "In store", "count": 1},
    ]  # fmt: skip


def test_question_stats_text_recent(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r, t = qid(form, "rating"), qid(form, "long_text")
    for day in range(1, 13):
        backdated_submit(
            form,
            [{"question_id": r, "value_number": 3}, {"question_id": t, "value_text": f"comment {day}"}],
            when=utc(2026, 1, day),
        )
    body = _get(client, f"questions/{t}", auth_headers, **RANGE)
    assert body["type"] == "long_text"
    assert body["total_answers"] == 12
    assert body["distribution"] == []
    assert body["recent_text"] == [f"comment {d}" for d in range(12, 2, -1)]  # 10 newest first


def test_question_stats_date_filter(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r = qid(form, "rating")
    backdated_submit(form, [{"question_id": r, "value_number": 1}], when=utc(2026, 1, 2))
    backdated_submit(form, [{"question_id": r, "value_number": 5}], when=utc(2026, 1, 20))
    body = _get(client, f"questions/{r}", auth_headers, date_from="2026-01-10", date_to="2026-01-31")
    assert body["total_answers"] == 1
    assert {d["value"]: d["count"] for d in body["distribution"]}["5"] == 1


def test_question_stats_not_found(
    client: TestClient,
    auth_headers: dict[str, str],
    form_factory: Callable[..., dict[str, Any]],
    other_user: AuthUser,
) -> None:
    a, b = form_factory(), form_factory()
    r = qid(a, "rating")
    assert client.get(f"{API}/questions/{r}", headers=other_user.headers).status_code == 404
    assert client.get(f"{API}/questions/999999", headers=auth_headers).status_code == 404
    # question belongs to a, but scope says form b
    assert (
        client.get(f"{API}/questions/{r}", params={"form_id": b["id"]}, headers=auth_headers).status_code
        == 404
    )
    assert (
        client.get(f"{API}/questions/{r}", params={"form_id": a["id"]}, headers=auth_headers).status_code
        == 200
    )


# --------------------------------------------------------------------------- range cap / overflow


@pytest.mark.parametrize("path", ["overview", "sentiment", "topics", "sources", "trends"])
def test_date_range_capped_for_every_endpoint(
    client: TestClient, auth_headers: dict[str, str], path: str
) -> None:
    res = client.get(
        f"{API}/{path}", params={"date_from": "2000-01-01", "date_to": "2026-01-01"}, headers=auth_headers
    )
    assert res.status_code == 400
    assert "too large" in res.json()["detail"]


def test_date_range_at_cap_is_allowed(client: TestClient, auth_headers: dict[str, str]) -> None:
    from app.services.analytics_service import MAX_TREND_DAYS

    end = date(2026, 1, 31)
    start = end - timedelta(days=MAX_TREND_DAYS - 1)
    res = client.get(
        f"{API}/overview",
        params={"date_from": start.isoformat(), "date_to": end.isoformat()},
        headers=auth_headers,
    )
    assert res.status_code == 200
    too_big = {"date_from": (start - timedelta(days=1)).isoformat(), "date_to": end.isoformat()}
    assert client.get(f"{API}/overview", params=too_big, headers=auth_headers).status_code == 400


def test_max_date_does_not_overflow(client: TestClient, auth_headers: dict[str, str]) -> None:
    for path in ("overview", "trends", "sentiment", "topics", "sources"):
        res = client.get(f"{API}/{path}", params={"date_to": "9999-12-31"}, headers=auth_headers)
        assert res.status_code == 200, (path, res.text)
    weekly = client.get(
        f"{API}/trends",
        params={"date_from": "9999-12-01", "date_to": "9999-12-31", "interval": "week"},
        headers=auth_headers,
    )
    assert weekly.status_code == 200
    assert (
        client.get(f"{API}/overview", params={"date_to": "0001-01-05"}, headers=auth_headers).status_code
        == 200
    )


def test_midnight_boundary_excluded_from_previous_day(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
    db: Session,
) -> None:
    from sqlalchemy import text

    r = qid(form, "rating")
    inside = backdated_submit(form, [{"question_id": r, "value_number": 5}], when=utc(2026, 1, 31, 23))
    edge = backdated_submit(form, [{"question_id": r, "value_number": 5}])
    start = backdated_submit(form, [{"question_id": r, "value_number": 5}])
    # Write the CURRENT_TIMESTAMP-style text format SQLite produces for server defaults.
    db.execute(text("UPDATE responses SET submitted_at = '2026-02-01 00:00:00' WHERE id = :i"), {"i": edge})
    db.execute(text("UPDATE responses SET submitted_at = '2026-01-01 00:00:00' WHERE id = :i"), {"i": start})
    db.commit()
    body = _get(client, "overview", auth_headers, **RANGE)
    assert body["total_responses"] == 2  # inside + start; the 2026-02-01 00:00:00 row is excluded
    assert inside


def test_question_stats_sql_grouping_counts(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
) -> None:
    r, sc = qid(form, "rating"), qid(form, "single_choice")
    for value, choice in ((5, "Online"), (5, "Online"), (2, "In store")):
        backdated_submit(
            form, [{"question_id": r, "value_number": value}, {"question_id": sc, "value_text": choice}]
        )
    rating = _get(client, f"questions/{r}", auth_headers, **RANGE)
    assert rating["total_answers"] == 3
    assert {d["value"]: d["count"] for d in rating["distribution"]} == {
        "1": 0,
        "2": 1,
        "3": 0,
        "4": 0,
        "5": 2,
    }
    choice = _get(client, f"questions/{sc}", auth_headers, **RANGE)
    assert choice["distribution"] == [{"value": "Online", "count": 2}, {"value": "In store", "count": 1}]


def test_topics_input_rows_capped(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    backdated_submit: Callable[..., int],
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services import analytics_service

    r = qid(form, "rating")
    old = backdated_submit(form, [{"question_id": r, "value_number": 1}], when=utc(2026, 1, 2))
    new = backdated_submit(form, [{"question_id": r, "value_number": 5}], when=utc(2026, 1, 20))
    set_sentiment(db, old, status="completed", label="negative", score=-0.5, topics=["old topic"])
    set_sentiment(db, new, status="completed", label="positive", score=0.5, topics=["new topic"])
    monkeypatch.setattr(analytics_service, "TOPICS_MAX_ROWS", 1)
    body = _get(client, "topics", auth_headers, **RANGE)
    assert [t["topic"] for t in body["items"]] == ["new topic"]
