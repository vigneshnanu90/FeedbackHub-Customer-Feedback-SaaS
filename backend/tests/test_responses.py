"""Responses inbox: listing filters, search, pagination, detail, delete and ownership."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Answer, SentimentAnalysis
from tests.conftest import AuthUser, qid, set_sentiment, set_submitted_at, utc


def _list(client: TestClient, form: dict[str, Any], headers: dict[str, str], **params: Any) -> dict[str, Any]:
    res = client.get(f"/api/v1/forms/{form['id']}/responses", params=params, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def _ids(page: dict[str, Any]) -> list[int]:
    return [item["id"] for item in page["items"]]


@pytest.fixture
def inbox(form: dict[str, Any], submit_ok: Callable[..., int], db: Session) -> dict[str, int]:
    """Four responses with distinct ratings, sources, dates, text and sentiment."""
    r, t, n = qid(form, "rating"), qid(form, "long_text"), qid(form, "nps")
    ids = {
        "a": submit_ok(form, [{"question_id": r, "value_number": 5}, {"question_id": t, "value_text": "Great COFFEE"},  # noqa: E501
                              {"question_id": n, "value_number": 10}], respondent_name="Alice"),
        "b": submit_ok(form, [{"question_id": r, "value_number": 2}, {"question_id": t, "value_text": "slow service"}],  # noqa: E501
                       src="qr", respondent_email="bob@corp.io"),
        "c": submit_ok(form, [{"question_id": r, "value_number": 3}], src="qr"),
        "d": submit_ok(form, [{"question_id": r, "value_number": 4}, {"question_id": t, "value_text": "100% fine"}]),  # noqa: E501
    }  # fmt: skip
    set_submitted_at(db, ids["a"], utc(2026, 1, 1))
    set_submitted_at(db, ids["b"], utc(2026, 1, 5))
    set_submitted_at(db, ids["c"], utc(2026, 1, 10))
    set_submitted_at(db, ids["d"], utc(2026, 1, 10, 18))
    set_sentiment(db, ids["a"], status="completed", label="positive", score=0.9, topics=["coffee"])
    set_sentiment(db, ids["b"], status="completed", label="negative", score=-0.7)
    set_sentiment(db, ids["c"], status="failed", error="boom")
    set_sentiment(db, ids["d"], status="pending")
    return ids


def test_list_newest_first_with_summary_fields(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], inbox: dict[str, int]
) -> None:
    page = _list(client, form, auth_headers)
    assert page["total"] == 4 and page["page"] == 1 and page["page_size"] == 20
    assert _ids(page) == [inbox["d"], inbox["c"], inbox["b"], inbox["a"]]
    a = next(i for i in page["items"] if i["id"] == inbox["a"])
    assert a["form_id"] == form["id"]
    assert a["respondent_name"] == "Alice"
    assert a["rating"] == 5 and a["rating_max"] == 5
    assert a["nps"] == 10
    assert a["excerpt"] == "Great COFFEE"
    assert a["source"] == "link"
    assert a["submitted_at"].startswith("2026-01-01T12:00:00")
    assert a["sentiment"]["status"] == "completed"
    assert a["sentiment"]["label"] == "positive"
    assert a["sentiment"]["topics"] == ["coffee"]
    c = next(i for i in page["items"] if i["id"] == inbox["c"])
    assert c["excerpt"] is None and c["nps"] is None and c["sentiment"]["status"] == "failed"


@pytest.mark.parametrize(
    ("sentiment", "expected"),
    [
        ("positive", ["a"]),
        ("negative", ["b"]),
        ("neutral", []),
        ("failed", ["c"]),
        ("pending", ["d"]),
        ("skipped", []),
    ],
)
def test_filter_by_sentiment(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    inbox: dict[str, int],
    sentiment: str,
    expected: list[str],
) -> None:
    page = _list(client, form, auth_headers, sentiment=sentiment)
    assert sorted(_ids(page)) == sorted(inbox[k] for k in expected)
    assert page["total"] == len(expected)


def test_filter_by_invalid_sentiment(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]
) -> None:
    res = client.get(
        f"/api/v1/forms/{form['id']}/responses", params={"sentiment": "angry"}, headers=auth_headers
    )
    assert res.status_code == 422


def test_filter_by_source(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], inbox: dict[str, int]
) -> None:
    assert sorted(_ids(_list(client, form, auth_headers, source="qr"))) == sorted([inbox["b"], inbox["c"]])
    assert sorted(_ids(_list(client, form, auth_headers, source="link"))) == sorted([inbox["a"], inbox["d"]])


def test_filter_by_rating_range(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], inbox: dict[str, int]
) -> None:
    assert sorted(_ids(_list(client, form, auth_headers, min_rating=4))) == sorted([inbox["a"], inbox["d"]])
    assert sorted(_ids(_list(client, form, auth_headers, max_rating=2))) == [inbox["b"]]
    assert sorted(_ids(_list(client, form, auth_headers, min_rating=3, max_rating=4))) == sorted(
        [inbox["c"], inbox["d"]]
    )


def test_rating_filter_excludes_unrated(
    client: TestClient,
    auth_headers: dict[str, str],
    form_factory: Callable[..., dict[str, Any]],
    submit_ok: Callable[..., int],
) -> None:
    f = form_factory(questions=[{"type": "short_text", "label": "Q"}, {"type": "nps", "label": "N"}])
    submit_ok(f, [{"question_id": f["questions"][0]["id"], "value_text": "hi"},
                  {"question_id": f["questions"][1]["id"], "value_number": 9}])  # fmt: skip
    assert _list(client, f, auth_headers, min_rating=0)["total"] == 0


def test_filter_by_date_inclusive(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], inbox: dict[str, int]
) -> None:
    page = _list(client, form, auth_headers, date_from="2026-01-05", date_to="2026-01-10")
    assert sorted(_ids(page)) == sorted([inbox["b"], inbox["c"], inbox["d"]])
    assert _ids(_list(client, form, auth_headers, date_to="2026-01-01")) == [inbox["a"]]
    assert _list(client, form, auth_headers, date_from="2026-02-01")["total"] == 0


def test_invalid_date_param(client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]) -> None:
    res = client.get(
        f"/api/v1/forms/{form['id']}/responses", params={"date_from": "01/02/2026"}, headers=auth_headers
    )
    assert res.status_code == 422


@pytest.mark.parametrize(
    ("q", "expected"),
    [
        ("coffee", ["a"]),
        ("ALICE", ["a"]),
        ("corp.io", ["b"]),
        ("SERVICE", ["b"]),
        ("100%", ["d"]),
        ("zzz", []),
    ],
)
def test_search_q(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    inbox: dict[str, int],
    q: str,
    expected: list[str],
) -> None:
    assert sorted(_ids(_list(client, form, auth_headers, q=q))) == sorted(inbox[k] for k in expected)


def test_percent_in_search_is_literal(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], inbox: dict[str, int]
) -> None:
    # "%" must not behave as a SQL wildcard
    assert _list(client, form, auth_headers, q="%")["total"] == 1


def test_combined_filters(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], inbox: dict[str, int]
) -> None:
    page = _list(client, form, auth_headers, source="qr", min_rating=3)
    assert _ids(page) == [inbox["c"]]


def test_pagination(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], inbox: dict[str, int]
) -> None:
    p1 = _list(client, form, auth_headers, page=1, page_size=3)
    p2 = _list(client, form, auth_headers, page=2, page_size=3)
    assert p1["total"] == p2["total"] == 4
    assert _ids(p1) == [inbox["d"], inbox["c"], inbox["b"]]
    assert _ids(p2) == [inbox["a"]]
    res = client.get(f"/api/v1/forms/{form['id']}/responses", params={"page_size": 101}, headers=auth_headers)
    assert res.status_code == 422


def test_excerpt_truncated_to_200(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], submit_ok: Callable[..., int]
) -> None:
    submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 1},
                     {"question_id": qid(form, "long_text"), "value_text": "word " * 100}])  # fmt: skip
    excerpt = _list(client, form, auth_headers)["items"][0]["excerpt"]
    assert len(excerpt) == 200
    assert excerpt.endswith("…")


def test_list_ownership(client: TestClient, form: dict[str, Any], other_user: AuthUser) -> None:
    res = client.get(f"/api/v1/forms/{form['id']}/responses", headers=other_user.headers)
    assert res.status_code == 404
    assert client.get(f"/api/v1/forms/{form['id']}/responses").status_code == 401


# --------------------------------------------------------------------------- detail


def test_detail_orders_answers_by_position(
    client: TestClient,
    auth_headers: dict[str, str],
    form_factory: Callable[..., dict[str, Any]],
    submit_ok: Callable[..., int],
) -> None:
    f = form_factory(
        title="Detail form",
        questions=[
            {"type": "long_text", "label": "Comments"},
            {"type": "rating", "label": "Stars", "scale_max": 10},
            {"type": "multiple_choice", "label": "Picks", "choices": ["x", "y"]},
            {"type": "nps", "label": "NPS"},
        ],
    )
    q = [x["id"] for x in f["questions"]]
    rid = submit_ok(
        f,
        # submitted in reverse order on purpose
        [
            {"question_id": q[3], "value_number": 7},
            {"question_id": q[2], "value_choices": ["y"]},
            {"question_id": q[1], "value_number": 8},
            {"question_id": q[0], "value_text": "ok"},
        ],
        respondent_name="Zed",
    )
    res = client.get(f"/api/v1/responses/{rid}", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["form_title"] == "Detail form"
    assert body["respondent_name"] == "Zed"
    assert body["rating"] == 8 and body["rating_max"] == 10 and body["nps"] == 7
    assert [a["question_id"] for a in body["answers"]] == q
    stars = body["answers"][1]
    assert stars == {
        "question_id": q[1],
        "question_label": "Stars",
        "question_type": "rating",
        "scale_max": 10,
        "value_text": None,
        "value_number": 8,
        "value_choices": None,
    }
    assert body["answers"][2]["value_choices"] == ["y"]
    assert body["answers"][0]["scale_max"] is None
    assert body["sentiment"]["status"] == "skipped"


def test_detail_not_found_and_ownership(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    other_user: AuthUser,
) -> None:
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 3}])
    assert client.get("/api/v1/responses/999999", headers=auth_headers).status_code == 404
    assert client.get(f"/api/v1/responses/{rid}", headers=other_user.headers).status_code == 404
    assert client.delete(f"/api/v1/responses/{rid}", headers=other_user.headers).status_code == 404
    assert client.get(f"/api/v1/responses/{rid}").status_code == 401


# --------------------------------------------------------------------------- delete


def test_delete_response_cascades(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
) -> None:
    keep = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 3}])
    rid = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 4},
                           {"question_id": qid(form, "short_text"), "value_text": "bye"}])  # fmt: skip
    res = client.delete(f"/api/v1/responses/{rid}", headers=auth_headers)
    assert res.status_code == 204
    assert client.get(f"/api/v1/responses/{rid}", headers=auth_headers).status_code == 404
    assert client.delete(f"/api/v1/responses/{rid}", headers=auth_headers).status_code == 404
    db.expire_all()
    assert db.scalar(select(func.count(Answer.id)).where(Answer.response_id == rid)) == 0
    assert (
        db.scalar(select(func.count(SentimentAnalysis.id)).where(SentimentAnalysis.response_id == rid)) == 0
    )
    assert _ids(_list(client, form, auth_headers)) == [keep]


# ---------------------------------------------------------------- range validation / overflow / scoping


def test_list_max_date_does_not_500(
    client: TestClient, form: dict[str, Any], auth_headers: dict[str, str], inbox: dict[str, int]
) -> None:
    page = _list(client, form, auth_headers, date_to="9999-12-31")
    assert page["total"] == 4


def test_list_inverted_ranges_400(
    client: TestClient, form: dict[str, Any], auth_headers: dict[str, str]
) -> None:
    url = f"/api/v1/forms/{form['id']}/responses"
    res = client.get(url, params={"date_from": "2026-02-01", "date_to": "2026-01-01"}, headers=auth_headers)
    assert res.status_code == 400 and "date_from" in res.json()["detail"]
    res = client.get(url, params={"min_rating": 4, "max_rating": 2}, headers=auth_headers)
    assert res.status_code == 400 and "min_rating" in res.json()["detail"]
    assert client.get(url, params={"min_rating": 3, "max_rating": 3}, headers=auth_headers).status_code == 200


def test_list_midnight_boundary(
    client: TestClient,
    form: dict[str, Any],
    auth_headers: dict[str, str],
    submit_ok: Callable[..., int],
    db: Session,
) -> None:
    from sqlalchemy import text

    r = qid(form, "rating")
    on_day = submit_ok(form, [{"question_id": r, "value_number": 5}])
    next_midnight = submit_ok(form, [{"question_id": r, "value_number": 5}])
    db.execute(text("UPDATE responses SET submitted_at = '2026-01-10 00:00:00' WHERE id = :i"), {"i": on_day})
    db.execute(
        text("UPDATE responses SET submitted_at = '2026-01-11 00:00:00' WHERE id = :i"), {"i": next_midnight}
    )
    db.commit()
    page = _list(client, form, auth_headers, date_from="2026-01-10", date_to="2026-01-10")
    assert _ids(page) == [on_day]


def test_filter_subqueries_scoped_to_form(
    client: TestClient,
    form: dict[str, Any],
    form_factory: Callable[..., dict[str, Any]],
    auth_headers: dict[str, str],
    submit_ok: Callable[..., int],
    db: Session,
) -> None:
    from sqlalchemy.dialects import sqlite

    from app.services.response_service import ResponseFilters, _filter_conditions

    other = form_factory()
    mine = submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5},
                            {"question_id": qid(form, "long_text"), "value_text": "needle"}])  # fmt: skip
    submit_ok(other, [{"question_id": qid(other, "rating"), "value_number": 5},
                      {"question_id": qid(other, "long_text"), "value_text": "needle"}])  # fmt: skip
    set_sentiment(db, mine, status="completed", label="positive", score=0.5)
    page = _list(client, form, auth_headers, q="needle", min_rating=5, sentiment="positive")
    assert _ids(page) == [mine]
    filters = ResponseFilters(sentiment="positive", min_rating=1, q="x")
    sql = [str(c.compile(dialect=sqlite.dialect())) for c in _filter_conditions(form["id"], filters)]
    # form condition + sentiment + rating + search, each subquery restricted to the form
    assert sum("responses.form_id" in part for part in sql) == 4
