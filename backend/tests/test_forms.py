"""Form CRUD, question validation rules, PUT diffing, duplicate, status, search, pagination, ownership."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Answer, Form, Question, Response
from app.services import form_service
from tests.conftest import AuthUser, all_types_questions, qid, set_sentiment

API = "/api/v1/forms"
FormFactory = Callable[..., dict[str, Any]]


def _body(questions: list[dict[str, Any]] | None = None, **fields: Any) -> dict[str, Any]:
    return {"title": "Survey", "questions": questions or [{"type": "short_text", "label": "Q"}], **fields}


# --------------------------------------------------------------------------- create / read


def test_create_form_returns_form_out(client: TestClient, auth_headers: dict[str, str]) -> None:
    res = client.post(
        API,
        json={
            "title": "  Store visit  ",
            "description": "   ",
            "thank_you_message": "",
            "questions": all_types_questions(),
        },
        headers=auth_headers,
    )
    assert res.status_code == 201
    body = res.json()
    assert body["title"] == "Store visit"
    assert body["description"] is None
    assert body["thank_you_message"] == "Thanks for your feedback!"
    assert body["is_active"] is True
    assert body["logo_url"] is None
    assert len(body["slug"]) == 10
    assert body["public_url"] == f"http://localhost:5173/f/{body['slug']}"
    assert [q["position"] for q in body["questions"]] == list(range(6))
    assert [q["type"] for q in body["questions"]] == [
        "rating", "nps", "short_text", "long_text", "single_choice", "multiple_choice",
    ]  # fmt: skip
    rating = body["questions"][0]
    assert rating["scale_max"] == 5 and rating["choices"] is None and rating["is_required"] is True
    assert body["questions"][1]["scale_max"] is None
    assert body["questions"][4]["choices"] == ["Online", "In store"]
    assert body["created_at"] and body["updated_at"]


def test_rating_scale_max_defaults_to_five(client: TestClient, auth_headers: dict[str, str]) -> None:
    res = client.post(API, json=_body([{"type": "rating", "label": "R"}]), headers=auth_headers)
    assert res.status_code == 201
    assert res.json()["questions"][0]["scale_max"] == 5


def test_choices_are_trimmed(client: TestClient, auth_headers: dict[str, str]) -> None:
    res = client.post(
        API,
        json=_body([{"type": "single_choice", "label": "C", "choices": [" a ", "b"]}]),
        headers=auth_headers,
    )
    assert res.json()["questions"][0]["choices"] == ["a", "b"]


def test_text_question_empty_choices_list_accepted_as_null(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    res = client.post(
        API, json=_body([{"type": "long_text", "label": "T", "choices": []}]), headers=auth_headers
    )
    assert res.status_code == 201
    assert res.json()["questions"][0]["choices"] is None


@pytest.mark.parametrize(
    "question",
    [
        {"type": "single_choice", "label": "C"},
        {"type": "single_choice", "label": "C", "choices": ["only"]},
        {"type": "multiple_choice", "label": "C", "choices": ["a", "a"]},
        {"type": "multiple_choice", "label": "C", "choices": ["a", " "]},
        {"type": "single_choice", "label": "C", "choices": ["a", "x" * 101]},
        {"type": "single_choice", "label": "C", "choices": [f"c{i}" for i in range(21)]},
        {"type": "rating", "label": "R", "scale_max": 2},
        {"type": "rating", "label": "R", "scale_max": 11},
        {"type": "nps", "label": "N", "scale_max": 10},
        {"type": "nps", "label": "N", "choices": ["a", "b"]},
        {"type": "short_text", "label": "T", "choices": ["a", "b"]},
        {"type": "long_text", "label": "T", "scale_max": 5},
        {"type": "short_text", "label": ""},
        {"type": "short_text", "label": "   "},
        {"type": "short_text", "label": "x" * 301},
        {"type": "short_text", "label": "T", "help_text": "h" * 501},
        {"type": "dropdown", "label": "T"},
    ],
)
def test_question_validation_rules(
    client: TestClient, auth_headers: dict[str, str], question: dict[str, Any]
) -> None:
    assert client.post(API, json=_body([question]), headers=auth_headers).status_code == 422


def test_choice_boundaries_accepted(client: TestClient, auth_headers: dict[str, str]) -> None:
    questions = [
        {"type": "single_choice", "label": "two", "choices": ["a", "b"]},
        {"type": "multiple_choice", "label": "twenty", "choices": [f"c{i}" for i in range(20)]},
        {"type": "rating", "label": "r3", "scale_max": 3},
        {"type": "rating", "label": "r10", "scale_max": 10},
    ]
    assert client.post(API, json=_body(questions), headers=auth_headers).status_code == 201


def test_form_requires_at_least_one_question(client: TestClient, auth_headers: dict[str, str]) -> None:
    res = client.post(API, json={"title": "Empty", "questions": []}, headers=auth_headers)
    assert res.status_code == 422


def test_form_allows_50_questions_but_not_51(client: TestClient, auth_headers: dict[str, str]) -> None:
    fifty = [{"type": "short_text", "label": f"Q{i}"} for i in range(50)]
    assert client.post(API, json=_body(fifty), headers=auth_headers).status_code == 201
    fifty_one = [*fifty, {"type": "short_text", "label": "Q50"}]
    assert client.post(API, json=_body(fifty_one), headers=auth_headers).status_code == 422


@pytest.mark.parametrize(
    "fields",
    [{"title": ""}, {"title": "x" * 201}, {"thank_you_message": "t" * 501}, {"description": "d" * 5001}],
)
def test_form_field_validation(
    client: TestClient, auth_headers: dict[str, str], fields: dict[str, Any]
) -> None:
    assert client.post(API, json=_body(**fields), headers=auth_headers).status_code == 422


def test_forms_require_auth(client: TestClient) -> None:
    assert client.get(API).status_code == 401
    assert client.post(API, json=_body()).status_code == 401


def test_get_form(client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]) -> None:
    res = client.get(f"{API}/{form['id']}", headers=auth_headers)
    assert res.status_code == 200
    assert res.json() == form


def test_slugs_are_unique(form_factory: FormFactory) -> None:
    slugs = {form_factory()["slug"] for _ in range(5)}
    assert len(slugs) == 5


def test_slug_collision_retries(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    sequence = iter([form["slug"], form["slug"], "freshslug1"])
    monkeypatch.setattr(form_service, "generate_slug", lambda: next(sequence))
    res = client.post(API, json=_body(), headers=auth_headers)
    assert res.status_code == 201
    assert res.json()["slug"] == "freshslug1"


def test_slug_collision_gives_up(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(form_service, "generate_slug", lambda: form["slug"])
    res = client.post(API, json=_body(), headers=auth_headers)
    assert res.status_code == 500
    assert res.json()["code"] == "SLUG_COLLISION"


# --------------------------------------------------------------------------- ownership


def test_other_users_forms_are_404(client: TestClient, form: dict[str, Any], other_user: AuthUser) -> None:
    h = other_user.headers
    fid = form["id"]
    assert client.get(f"{API}/{fid}", headers=h).status_code == 404
    assert client.put(f"{API}/{fid}", json=_body(), headers=h).status_code == 404
    assert client.delete(f"{API}/{fid}", headers=h).status_code == 404
    assert client.post(f"{API}/{fid}/duplicate", headers=h).status_code == 404
    assert client.patch(f"{API}/{fid}/status", json={"is_active": False}, headers=h).status_code == 404
    assert client.get(API, headers=h).json()["total"] == 0


def test_unknown_form_404(client: TestClient, auth_headers: dict[str, str]) -> None:
    assert client.get(f"{API}/12345", headers=auth_headers).status_code == 404


# --------------------------------------------------------------------------- update (PUT diffing)


def _as_inputs(form: dict[str, Any]) -> list[dict[str, Any]]:
    keys = ("id", "type", "label", "help_text", "is_required", "choices", "scale_max")
    return [{k: q[k] for k in keys} for q in form["questions"]]


def test_update_diffs_questions_by_id(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
) -> None:
    rating_id, text_id, nps_id = qid(form, "rating"), qid(form, "long_text"), qid(form, "nps")
    submit_ok(form, [
        {"question_id": rating_id, "value_number": 4},
        {"question_id": text_id, "value_text": "great"},
        {"question_id": nps_id, "value_number": 9},
    ])  # fmt: skip

    inputs = {q["id"]: q for q in _as_inputs(form)}
    rating = {**inputs[rating_id], "label": "Rate us (renamed)", "scale_max": 10}
    text = inputs[text_id]
    payload = {
        "title": "Renamed",
        "description": None,
        "thank_you_message": "Cheers",
        # reorder: text first, rating second, a brand-new question last; nps (and others) dropped
        "questions": [text, rating, {"type": "short_text", "label": "New one"}],
    }
    res = client.put(f"{API}/{form['id']}", json=payload, headers=auth_headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["title"] == "Renamed"
    assert body["thank_you_message"] == "Cheers"
    assert body["slug"] == form["slug"]
    qs = body["questions"]
    assert [q["id"] for q in qs[:2]] == [text_id, rating_id]
    assert [q["position"] for q in qs] == [0, 1, 2]
    assert qs[1]["label"] == "Rate us (renamed)" and qs[1]["scale_max"] == 10
    assert qs[2]["id"] not in {q["id"] for q in form["questions"]}

    # answers of kept questions survive; answers of the removed nps question cascade away
    db.expire_all()
    kept = set(db.scalars(select(Answer.question_id)))
    assert kept == {rating_id, text_id}
    assert db.get(Question, nps_id) is None


def test_update_type_change_allowed_without_answers(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]
) -> None:
    inputs = _as_inputs(form)
    short = next(q for q in inputs if q["type"] == "short_text")
    short.update(type="long_text")
    res = client.put(f"{API}/{form['id']}", json={"title": "T", "questions": inputs}, headers=auth_headers)
    assert res.status_code == 200
    assert next(q for q in res.json()["questions"] if q["id"] == short["id"])["type"] == "long_text"


def test_update_type_change_with_answers_conflicts(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], submit_ok: Callable[..., int]
) -> None:
    short_id = qid(form, "short_text")
    submit_ok(
        form,
        [
            {"question_id": qid(form, "rating"), "value_number": 3},
            {"question_id": short_id, "value_text": "x"},
        ],
    )
    inputs = _as_inputs(form)
    next(q for q in inputs if q["id"] == short_id).update(type="long_text")
    res = client.put(f"{API}/{form['id']}", json={"title": "T", "questions": inputs}, headers=auth_headers)
    assert res.status_code == 409
    assert "Your city" in res.json()["detail"]
    # nothing changed
    assert client.get(f"{API}/{form['id']}", headers=auth_headers).json()["title"] == form["title"]


def test_update_rejects_foreign_question_id(
    client: TestClient, auth_headers: dict[str, str], form_factory: FormFactory
) -> None:
    a, b = form_factory(), form_factory()
    foreign = _as_inputs(b)[0]
    res = client.put(f"{API}/{a['id']}", json={"title": "T", "questions": [foreign]}, headers=auth_headers)
    assert res.status_code == 422


def test_update_rejects_duplicate_question_ids(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]
) -> None:
    first = _as_inputs(form)[2]
    res = client.put(
        f"{API}/{form['id']}", json={"title": "T", "questions": [first, first]}, headers=auth_headers
    )
    assert res.status_code == 422


def test_update_requires_questions(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]
) -> None:
    res = client.put(f"{API}/{form['id']}", json={"title": "T", "questions": []}, headers=auth_headers)
    assert res.status_code == 422


# --------------------------------------------------------------------------- delete / duplicate / status


def test_delete_form_cascades(
    client: TestClient,
    auth_headers: dict[str, str],
    form: dict[str, Any],
    submit_ok: Callable[..., int],
    db: Session,
) -> None:
    submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    assert client.delete(f"{API}/{form['id']}", headers=auth_headers).status_code == 204
    assert client.get(f"{API}/{form['id']}", headers=auth_headers).status_code == 404
    db.expire_all()
    assert db.scalar(select(func.count(Question.id))) == 0
    assert db.scalar(select(func.count(Response.id))) == 0
    assert db.scalar(select(func.count(Answer.id))) == 0


def test_duplicate_form(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], submit_ok: Callable[..., int]
) -> None:
    submit_ok(form, [{"question_id": qid(form, "rating"), "value_number": 5}])
    client.patch(f"{API}/{form['id']}/status", json={"is_active": False}, headers=auth_headers)
    res = client.post(f"{API}/{form['id']}/duplicate", headers=auth_headers)
    assert res.status_code == 201
    copy = res.json()
    assert copy["id"] != form["id"]
    assert copy["slug"] != form["slug"]
    assert copy["title"] == "Customer survey (copy)"
    assert copy["is_active"] is True
    strip = [{k: v for k, v in q.items() if k != "id"} for q in form["questions"]]
    assert [{k: v for k, v in q.items() if k != "id"} for q in copy["questions"]] == strip
    assert not {q["id"] for q in copy["questions"]} & {q["id"] for q in form["questions"]}

    listing = client.get(API, headers=auth_headers).json()["items"]
    counts = {f["id"]: f["response_count"] for f in listing}
    assert counts == {form["id"]: 1, copy["id"]: 0}


def test_duplicate_long_title_is_truncated(
    client: TestClient, auth_headers: dict[str, str], form_factory: FormFactory
) -> None:
    original = form_factory(title="x" * 200)
    copy = client.post(f"{API}/{original['id']}/duplicate", headers=auth_headers).json()
    assert len(copy["title"]) == 200
    assert copy["title"].endswith(" (copy)")


def test_set_status(client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]) -> None:
    res = client.patch(f"{API}/{form['id']}/status", json={"is_active": False}, headers=auth_headers)
    assert res.status_code == 200 and res.json()["is_active"] is False
    res = client.patch(f"{API}/{form['id']}/status", json={"is_active": True}, headers=auth_headers)
    assert res.json()["is_active"] is True
    assert client.patch(f"{API}/{form['id']}/status", json={}, headers=auth_headers).status_code == 422


# --------------------------------------------------------------------------- list


def test_list_forms_newest_first_with_counts(
    client: TestClient,
    auth_headers: dict[str, str],
    form_factory: FormFactory,
    submit_ok: Callable[..., int],
    db: Session,
) -> None:
    first = form_factory(title="First")
    second = form_factory(title="Second", questions=[{"type": "short_text", "label": "Only"}])
    r1 = submit_ok(first, [{"question_id": qid(first, "rating"), "value_number": 5}])
    r2 = submit_ok(first, [{"question_id": qid(first, "rating"), "value_number": 1}])
    submit_ok(first, [{"question_id": qid(first, "rating"), "value_number": 3}])
    set_sentiment(db, r1, status="completed", label="positive", score=0.9)
    set_sentiment(db, r2, status="completed", label="negative", score=-0.4)

    res = client.get(API, headers=auth_headers)
    assert res.status_code == 200
    page = res.json()
    assert page["total"] == 2 and page["page"] == 1 and page["page_size"] == 20
    items = page["items"]
    assert [i["id"] for i in items] == [second["id"], first["id"]]
    by_id = {i["id"]: i for i in items}
    assert by_id[first["id"]]["question_count"] == 6
    assert by_id[first["id"]]["response_count"] == 3
    assert by_id[first["id"]]["avg_sentiment_score"] == pytest.approx(0.25)
    assert by_id[second["id"]]["question_count"] == 1
    assert by_id[second["id"]]["response_count"] == 0
    assert by_id[second["id"]]["avg_sentiment_score"] is None
    assert by_id[first["id"]]["public_url"].endswith(f"/f/{first['slug']}")


def test_list_forms_search_case_insensitive(
    client: TestClient, auth_headers: dict[str, str], form_factory: FormFactory
) -> None:
    form_factory(title="Coffee Shop Survey")
    form_factory(title="Gym feedback")
    res = client.get(API, params={"search": "  COFFEE "}, headers=auth_headers).json()
    assert res["total"] == 1
    assert res["items"][0]["title"] == "Coffee Shop Survey"
    assert client.get(API, params={"search": "nothing"}, headers=auth_headers).json()["total"] == 0
    assert client.get(API, params={"search": "  "}, headers=auth_headers).json()["total"] == 2


def test_list_forms_pagination(
    client: TestClient, auth_headers: dict[str, str], form_factory: FormFactory
) -> None:
    ids = [form_factory(title=f"F{i}")["id"] for i in range(5)]
    p1 = client.get(API, params={"page": 1, "page_size": 2}, headers=auth_headers).json()
    p3 = client.get(API, params={"page": 3, "page_size": 2}, headers=auth_headers).json()
    p4 = client.get(API, params={"page": 4, "page_size": 2}, headers=auth_headers).json()
    assert p1["total"] == 5 and len(p1["items"]) == 2
    assert [i["id"] for i in p1["items"]] == ids[::-1][:2]
    assert [i["id"] for i in p3["items"]] == [ids[0]]
    assert p4["items"] == []


@pytest.mark.parametrize("params", [{"page": 0}, {"page_size": 0}, {"page_size": 101}])
def test_list_forms_pagination_bounds(
    client: TestClient, auth_headers: dict[str, str], params: dict[str, int]
) -> None:
    assert client.get(API, params=params, headers=auth_headers).status_code == 422


def test_forms_are_scoped_to_owner(
    client: TestClient, form_factory: FormFactory, user: AuthUser, other_user: AuthUser, db: Session
) -> None:
    form_factory()
    form_factory(headers=other_user.headers, title="Theirs")
    mine = client.get(API, headers=user.headers).json()
    assert mine["total"] == 1 and mine["items"][0]["title"] == "Customer survey"
    assert db.scalar(select(func.count(Form.id))) == 2


def test_list_search_escapes_like_wildcards(
    client: TestClient, form_factory: Any, auth_headers: dict[str, str]
) -> None:
    form_factory(title="100% happy")
    form_factory(title="1000 happy")
    res = client.get("/api/v1/forms", params={"search": "100%"}, headers=auth_headers)
    assert res.status_code == 200
    assert [f["title"] for f in res.json()["items"]] == ["100% happy"]


def test_list_aggregates_only_own_forms(
    client: TestClient, form_factory: Any, auth_headers: dict[str, str], other_user: Any
) -> None:
    mine = form_factory()
    form_factory(headers=other_user.headers)
    items = client.get("/api/v1/forms", headers=auth_headers).json()["items"]
    assert [f["id"] for f in items] == [mine["id"]]
    assert items[0]["question_count"] == len(mine["questions"])
