"""Health endpoint, app wiring and shared exception handlers."""

from fastapi.testclient import TestClient

from app.main import app


def test_health(client: TestClient) -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "healthy"}


def test_all_contract_routes_registered() -> None:
    paths = app.openapi()["paths"]
    expected = {
        "/api/v1/auth/register": {"post"},
        "/api/v1/auth/login": {"post"},
        "/api/v1/auth/refresh": {"post"},
        "/api/v1/auth/logout": {"post"},
        "/api/v1/auth/me": {"get", "put"},
        "/api/v1/auth/google": {"get"},
        "/api/v1/auth/google/callback": {"get"},
        "/api/v1/forms": {"get", "post"},
        "/api/v1/forms/{form_id}": {"get", "put", "delete"},
        "/api/v1/forms/{form_id}/duplicate": {"post"},
        "/api/v1/forms/{form_id}/status": {"patch"},
        "/api/v1/forms/{form_id}/share": {"get"},
        "/api/v1/forms/{form_id}/qr": {"get"},
        "/api/v1/public/forms/{slug}": {"get"},
        "/api/v1/public/forms/{slug}/responses": {"post"},
        "/api/v1/forms/{form_id}/responses": {"get"},
        "/api/v1/responses/{response_id}": {"get", "delete"},
        "/api/v1/responses/{response_id}/analyze": {"post"},
        "/api/v1/forms/{form_id}/analyze-pending": {"post"},
        "/api/v1/analytics/overview": {"get"},
        "/api/v1/analytics/trends": {"get"},
        "/api/v1/analytics/sentiment": {"get"},
        "/api/v1/analytics/topics": {"get"},
        "/api/v1/analytics/questions/{question_id}": {"get"},
        "/api/v1/analytics/sources": {"get"},
        "/health": {"get"},
    }
    for path, methods in expected.items():
        assert path in paths, path
        assert methods <= set(paths[path]), (path, set(paths[path]))


def test_app_exception_shape(client: TestClient, auth_headers: dict[str, str]) -> None:
    res = client.get("/api/v1/forms/999999", headers=auth_headers)
    assert res.status_code == 404
    assert res.json() == {"detail": "Form not found", "code": "NOT_FOUND"}


def test_cors_allows_frontend_origin(client: TestClient) -> None:
    res = client.options(
        "/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_get_db_yields_and_closes_session(session_factory) -> None:  # type: ignore[no-untyped-def]
    from sqlalchemy import text

    from app import database

    gen = database.get_db()
    session = next(gen)
    assert session.execute(text("SELECT 1")).scalar() == 1
    gen.close()


def test_app_engine_enables_sqlite_foreign_keys() -> None:
    from sqlalchemy import text

    from app import database

    with database.engine.connect() as conn:
        assert conn.execute(text("PRAGMA foreign_keys")).scalar() == 1


def test_model_reprs() -> None:
    from app.models import Answer, Form, Question, RefreshToken, Response, SentimentAnalysis, User

    assert "slug='abc'" in repr(Form(id=1, slug="abc"))
    assert "form_id=1" in repr(Question(id=2, form_id=1, type="rating"))
    assert "Response id=3" in repr(Response(id=3, form_id=1))
    assert "response_id=3" in repr(Answer(id=4, response_id=3, question_id=2))
    assert "status=pending" in repr(SentimentAnalysis(id=5, response_id=3, status="pending"))
    assert "a@b.c" in repr(User(id=6, email="a@b.c"))
    assert "revoked=False" in repr(RefreshToken(id=7, user_id=6, revoked=False))
