"""Demo seed script against the test database."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AnalysisStatus, Answer, Form, Question, Response, SentimentAnalysis, User
from scripts import seed as seed_script


def _counts(db: Session) -> dict[str, int]:
    db.expire_all()
    return {
        "users": db.scalar(select(func.count(User.id))) or 0,
        "forms": db.scalar(select(func.count(Form.id))) or 0,
        "questions": db.scalar(select(func.count(Question.id))) or 0,
        "responses": db.scalar(select(func.count(Response.id))) or 0,
        "answers": db.scalar(select(func.count(Answer.id))) or 0,
        "analyses": db.scalar(select(func.count(SentimentAnalysis.id))) or 0,
    }


def test_seed_creates_demo_data_and_is_idempotent(db: Session, client: TestClient) -> None:
    seed_script.main()
    first = _counts(db)
    assert first["users"] == 1
    assert first["forms"] == 2
    assert first["questions"] == 8
    assert first["responses"] == 50
    assert first["analyses"] == 50
    statuses = set(db.scalars(select(SentimentAnalysis.status)))
    assert statuses == {AnalysisStatus.completed}

    seed_script.main()  # rerun: forms are reset, not duplicated
    assert _counts(db) == first

    # the demo account can log in and sees populated analytics
    res = client.post(
        "/api/v1/auth/login", json={"email": seed_script.DEMO_EMAIL, "password": seed_script.DEMO_PASSWORD}
    )
    assert res.status_code == 200
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}
    forms = client.get("/api/v1/forms", headers=headers).json()
    assert forms["total"] == 2
    assert sum(f["response_count"] for f in forms["items"]) == 50
    overview = client.get("/api/v1/analytics/overview", headers=headers).json()
    assert overview["total_responses"] == 50
    assert overview["analyzed_count"] == 50
    assert overview["nps"] is not None and overview["avg_rating"] is not None


def test_seed_resets_existing_demo_user(db: Session) -> None:
    db.add(User(email=seed_script.DEMO_EMAIL, hashed_password="old", is_active=False))
    db.commit()
    user = seed_script.seed(db, support_count=3, store_count=2)
    assert user.is_active and user.is_verified
    assert _counts(db)["responses"] == 5
