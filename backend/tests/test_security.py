"""Unit tests for app.auth.security and the bearer dependency."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient

from app.auth import security
from app.config import settings
from app.utils.slug import SLUG_ALPHABET, generate_slug
from app.utils.urls import public_form_url, qr_target_url


def test_hash_and_verify_password() -> None:
    hashed = security.hash_password("correct horse")
    assert hashed != "correct horse"
    assert hashed.startswith("$2")
    assert security.verify_password("correct horse", hashed)
    assert not security.verify_password("wrong", hashed)


def test_verify_password_handles_missing_and_malformed_hash() -> None:
    assert security.verify_password("x", None) is False
    assert security.verify_password("x", "") is False
    assert security.verify_password("x", "garbage") is False


def test_long_passwords_truncated_consistently() -> None:
    long_pw = "é" * 100  # 200 bytes in UTF-8, beyond bcrypt's 72-byte limit
    hashed = security.hash_password(long_pw)
    assert security.verify_password(long_pw, hashed)


def test_access_token_roundtrip_and_claims() -> None:
    token = security.create_access_token(42)
    assert security.decode_access_token(token) == 42
    claims = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    assert claims["sub"] == "42"
    assert claims["type"] == "access"
    assert claims["exp"] > claims["iat"]


def test_expired_access_token_rejected() -> None:
    token = security.create_access_token(1, expires_delta=timedelta(seconds=-5))
    assert security.decode_access_token(token) is None


def _encode(payload: dict[str, object], key: str | None = None) -> str:
    return jwt.encode(payload, key or settings.SECRET_KEY, algorithm=settings.ALGORITHM)


@pytest.mark.parametrize(
    "payload",
    [
        {"sub": "1", "type": "refresh"},  # wrong type
        {"sub": "abc", "type": "access"},  # non-numeric subject
        {"type": "access"},  # missing sub
        {"sub": "1"},  # missing type
    ],
)
def test_invalid_access_tokens(payload: dict[str, object]) -> None:
    payload = {**payload, "exp": datetime.now(UTC) + timedelta(minutes=5)}
    assert security.decode_access_token(_encode(payload)) is None


def test_token_signed_with_other_key_rejected() -> None:
    token = _encode(
        {"sub": "1", "type": "access", "exp": datetime.now(UTC) + timedelta(minutes=5)},
        key="a-completely-different-signing-key-0123456789",
    )
    assert security.decode_access_token(token) is None
    assert security.decode_access_token("not.a.jwt") is None


def test_refresh_token_and_hash() -> None:
    a, b = security.generate_refresh_token(), security.generate_refresh_token()
    assert a != b and len(a) >= 60
    digest = security.hash_token(a)
    assert len(digest) == 64 and digest == security.hash_token(a)


def test_hash_ip() -> None:
    assert security.hash_ip(None) is None
    assert security.hash_ip("") is None
    digest = security.hash_ip("1.2.3.4")
    assert digest is not None and len(digest) == 64
    assert "1.2.3.4" not in digest
    assert digest != security.hash_ip("1.2.3.5")


def test_slug_generation() -> None:
    slug = generate_slug()
    assert len(slug) == 10
    assert set(slug) <= set(SLUG_ALPHABET)
    assert len({generate_slug() for _ in range(50)}) == 50


def test_public_urls() -> None:
    assert public_form_url("abc") == "http://localhost:5173/f/abc"
    assert qr_target_url("abc") == "http://localhost:5173/f/abc?src=qr"


@pytest.mark.parametrize(
    "header",
    ["", "Bearer", "Basic dXNlcjpwYXNz", "Bearer not-a-token"],
)
def test_protected_route_rejects_bad_auth_headers(client: TestClient, header: str) -> None:
    headers = {"Authorization": header} if header else {}
    res = client.get("/api/v1/forms", headers=headers)
    assert res.status_code == 401
    assert res.json()["detail"] == "Not authenticated"


def test_inactive_user_token_rejected(client: TestClient, user, db) -> None:  # type: ignore[no-untyped-def]
    from sqlalchemy import update

    from app.models import User

    db.execute(update(User).where(User.id == user.id).values(is_active=False))
    db.commit()
    assert client.get("/api/v1/auth/me", headers=user.headers).status_code == 401
