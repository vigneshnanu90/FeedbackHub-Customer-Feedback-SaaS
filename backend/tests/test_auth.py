"""Auth endpoints: register/login/refresh/logout/me, Google OAuth and rate limiting."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth import google
from app.auth.google import GoogleOAuthError, GoogleUserInfo
from app.auth.security import create_access_token, hash_token
from app.config import settings
from app.models import RefreshToken, User
from app.rate_limit import limiter
from tests.conftest import AuthUser

API = "/api/v1/auth"


# --------------------------------------------------------------------------- register


def test_register_returns_token_pair_and_normalizes_email(client: TestClient, db: Session) -> None:
    res = client.post(
        f"{API}/register",
        json={
            "email": "  New@Example.COM ",
            "password": "password123",
            "full_name": " Ada ",
            "company_name": "",
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"] and body["refresh_token"]

    user = db.scalar(select(User).where(User.email == "new@example.com"))
    assert user is not None
    assert user.full_name == "Ada"
    assert user.company_name is None
    assert user.hashed_password and user.hashed_password != "password123"
    stored = db.scalar(select(RefreshToken).where(RefreshToken.user_id == user.id))
    assert stored is not None
    assert stored.token_hash == hash_token(body["refresh_token"])  # only the hash is stored


def test_register_duplicate_email_conflict(client: TestClient, user: AuthUser) -> None:
    res = client.post(f"{API}/register", json={"email": "OWNER@example.com", "password": "password123"})
    assert res.status_code == 409
    assert res.json()["code"] == "CONFLICT"


@pytest.mark.parametrize(
    "payload",
    [
        {"email": "not-an-email", "password": "password123"},
        {"email": "a@example.com", "password": "short"},
        {"email": "a@example.com", "password": "x" * 129},
        {"email": "a@example.com"},
    ],
)
def test_register_validation(client: TestClient, payload: dict[str, str]) -> None:
    assert client.post(f"{API}/register", json=payload).status_code == 422


# --------------------------------------------------------------------------- login


def test_login_success_case_insensitive_email(client: TestClient, user: AuthUser) -> None:
    res = client.post(f"{API}/login", json={"email": "Owner@Example.com", "password": user.password})
    assert res.status_code == 200
    assert res.json()["token_type"] == "bearer"


def test_login_wrong_password(client: TestClient, user: AuthUser) -> None:
    res = client.post(f"{API}/login", json={"email": user.email, "password": "wrong-password"})
    assert res.status_code == 401
    assert res.json()["detail"] == "Invalid email or password"


def test_login_unknown_email(client: TestClient) -> None:
    res = client.post(f"{API}/login", json={"email": "ghost@example.com", "password": "password123"})
    assert res.status_code == 401
    assert res.json()["detail"] == "Invalid email or password"


def test_login_inactive_user(client: TestClient, user: AuthUser, db: Session) -> None:
    db.execute(update(User).where(User.id == user.id).values(is_active=False))
    db.commit()
    res = client.post(f"{API}/login", json={"email": user.email, "password": user.password})
    assert res.status_code == 401


def test_login_oauth_only_user(client: TestClient, db: Session) -> None:
    db.add(User(email="oauth@example.com", oauth_provider="google", oauth_id="sub-1", is_verified=True))
    db.commit()
    res = client.post(f"{API}/login", json={"email": "oauth@example.com", "password": "password123"})
    assert res.status_code == 401


def test_login_malformed_stored_hash(client: TestClient, db: Session) -> None:
    db.add(User(email="broken@example.com", hashed_password="not-a-bcrypt-hash"))
    db.commit()
    res = client.post(f"{API}/login", json={"email": "broken@example.com", "password": "password123"})
    assert res.status_code == 401


# --------------------------------------------------------------------------- refresh / logout


def test_refresh_rotates_token(client: TestClient, user: AuthUser) -> None:
    res = client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token})
    assert res.status_code == 200
    new = res.json()
    assert new["refresh_token"] != user.refresh_token
    assert (
        client.get(f"{API}/me", headers={"Authorization": f"Bearer {new['access_token']}"}).status_code == 200
    )

    # the new one can be rotated again
    newer = client.post(f"{API}/refresh", json={"refresh_token": new["refresh_token"]})
    assert newer.status_code == 200


def test_refresh_reuse_revokes_whole_family(client: TestClient, user: AuthUser, db: Session) -> None:
    new = client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token}).json()
    # presenting the already-rotated token again = theft signal ...
    reused = client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token})
    assert reused.status_code == 401
    # ... so every refresh token of that user is revoked, including the legit new one
    assert client.post(f"{API}/refresh", json={"refresh_token": new["refresh_token"]}).status_code == 401
    db.expire_all()
    active = db.scalars(
        select(RefreshToken).where(RefreshToken.user_id == user.id, RefreshToken.revoked.is_(False))
    ).all()
    assert active == []
    # password login still works and starts a fresh family
    assert (
        client.post(f"{API}/login", json={"email": user.email, "password": user.password}).status_code == 200
    )


def test_refresh_reuse_does_not_touch_other_users(
    client: TestClient, user: AuthUser, other_user: AuthUser
) -> None:
    client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token})
    client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token})  # reuse
    assert client.post(f"{API}/refresh", json={"refresh_token": other_user.refresh_token}).status_code == 200


def test_login_unknown_email_still_runs_bcrypt(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services import auth_service

    calls: list[str | None] = []
    real = auth_service.verify_password

    def _spy(password: str, hashed: str | None) -> bool:
        calls.append(hashed)
        return real(password, hashed)

    monkeypatch.setattr(auth_service, "verify_password", _spy)
    res = client.post(f"{API}/login", json={"email": "nobody@example.com", "password": "password123"})
    assert res.status_code == 401
    assert len(calls) == 1 and calls[0] and calls[0].startswith("$2")


def test_refresh_unknown_token(client: TestClient) -> None:
    res = client.post(f"{API}/refresh", json={"refresh_token": "does-not-exist"})
    assert res.status_code == 401
    assert res.json()["detail"] == "Invalid or expired refresh token"


def test_refresh_expired_token(client: TestClient, user: AuthUser, db: Session) -> None:
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.token_hash == hash_token(user.refresh_token))
        .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    db.commit()
    assert client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token}).status_code == 401


def test_refresh_inactive_user(client: TestClient, user: AuthUser, db: Session) -> None:
    db.execute(update(User).where(User.id == user.id).values(is_active=False))
    db.commit()
    assert client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token}).status_code == 401


def test_logout_revokes_and_is_idempotent(client: TestClient, user: AuthUser) -> None:
    assert client.post(f"{API}/logout", json={"refresh_token": user.refresh_token}).status_code == 204
    assert client.post(f"{API}/logout", json={"refresh_token": user.refresh_token}).status_code == 204
    assert client.post(f"{API}/logout", json={"refresh_token": "unknown"}).status_code == 204
    assert client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token}).status_code == 401


# --------------------------------------------------------------------------- me


def test_me_requires_auth(client: TestClient) -> None:
    res = client.get(f"{API}/me")
    assert res.status_code == 401
    assert res.json() == {"detail": "Not authenticated"}


def test_me_returns_user_out(client: TestClient, user_factory: Callable[..., AuthUser]) -> None:
    u = user_factory(email="me@example.com", full_name="Me Myself", company_name="Acme")
    body = client.get(f"{API}/me", headers=u.headers).json()
    assert body["email"] == "me@example.com"
    assert body["full_name"] == "Me Myself"
    assert body["company_name"] == "Acme"
    assert body["is_active"] is True
    assert body["is_verified"] is False
    assert body["is_admin"] is False
    assert body["oauth_provider"] is None
    assert body["created_at"].endswith(("+00:00", "Z"))
    assert "hashed_password" not in body


def test_update_me_partial(client: TestClient, user: AuthUser) -> None:
    res = client.put(f"{API}/me", json={"full_name": "New Name"}, headers=user.headers)
    assert res.status_code == 200
    assert res.json()["full_name"] == "New Name"

    res = client.put(f"{API}/me", json={"company_name": "Globex"}, headers=user.headers)
    assert res.json()["full_name"] == "New Name"  # untouched
    assert res.json()["company_name"] == "Globex"

    res = client.put(f"{API}/me", json={"company_name": "   "}, headers=user.headers)
    assert res.json()["company_name"] is None  # blank clears


def test_update_me_validation(client: TestClient, user: AuthUser) -> None:
    res = client.put(f"{API}/me", json={"full_name": "x" * 121}, headers=user.headers)
    assert res.status_code == 422


# --------------------------------------------------------------------------- Google OAuth


@pytest.fixture
def google_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "client-id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "client-secret")


def _fake_info(**overrides: object) -> GoogleUserInfo:
    data: dict[str, object] = {
        "sub": "google-sub-1",
        "email": "gina@example.com",
        "email_verified": True,
        "name": "Gina",
    }
    data.update(overrides)
    return GoogleUserInfo(**data)  # type: ignore[arg-type]


def _callback(client: TestClient, state: str = "abc", cookie: str | None = "abc", code: str | None = "code"):
    if cookie is not None:
        client.cookies.set("oauth_state", cookie)
    params = {k: v for k, v in {"state": state, "code": code}.items() if v is not None}
    res = client.get(f"{API}/google/callback", params=params, follow_redirects=False)
    client.cookies.clear()
    return res


def test_google_login_not_configured(client: TestClient) -> None:
    res = client.get(f"{API}/google", follow_redirects=False)
    assert res.status_code == 503
    assert res.json() == {"detail": "Google sign-in is not configured"}


def test_google_login_redirects_with_state_cookie(client: TestClient, google_configured: None) -> None:
    res = client.get(f"{API}/google", follow_redirects=False)
    assert res.status_code == 307
    location = urlparse(res.headers["location"])
    assert location.netloc == "accounts.google.com"
    query = parse_qs(location.query)
    assert query["client_id"] == ["client-id"]
    assert query["response_type"] == ["code"]
    state = query["state"][0]
    cookie_header = res.headers["set-cookie"]
    assert f"oauth_state={state}" in cookie_header
    assert "HttpOnly" in cookie_header
    assert "samesite=lax" in cookie_header.lower()
    assert "Max-Age=600" in cookie_header


def test_google_callback_state_mismatch(client: TestClient, google_configured: None) -> None:
    res = _callback(client, state="abc", cookie="different")
    assert res.status_code == 302
    assert res.headers["location"] == "http://localhost:5173/login?error=oauth_state"


def test_google_callback_missing_cookie(client: TestClient, google_configured: None) -> None:
    res = _callback(client, state="abc", cookie=None)
    assert res.headers["location"].endswith("/login?error=oauth_state")


def test_google_callback_missing_code(client: TestClient, google_configured: None) -> None:
    res = _callback(client, code=None)
    assert res.headers["location"].endswith("/login?error=oauth_failed")


def test_google_callback_creates_user(
    client: TestClient, db: Session, google_configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[str] = []

    def fake_fetch(code: str) -> GoogleUserInfo:
        seen.append(code)
        return _fake_info()

    monkeypatch.setattr(google, "fetch_user_info", fake_fetch)
    res = _callback(client, code="the-code")
    assert seen == ["the-code"]
    assert res.status_code == 302
    location = res.headers["location"]
    assert location.startswith("http://localhost:5173/auth/callback#")
    fragment = parse_qs(urlparse(location).fragment)
    access = fragment["access_token"][0]
    assert fragment["refresh_token"][0]
    # state cookie deleted
    assert 'oauth_state=""' in res.headers["set-cookie"] or "Max-Age=0" in res.headers["set-cookie"]

    me = client.get(f"{API}/me", headers={"Authorization": f"Bearer {access}"}).json()
    assert me["email"] == "gina@example.com"
    assert me["oauth_provider"] == "google"
    assert me["is_verified"] is True
    created = db.scalar(select(User).where(User.email == "gina@example.com"))
    assert created is not None and created.hashed_password is None and created.full_name == "Gina"


def test_google_callback_links_existing_email_account(
    client: TestClient, user: AuthUser, db: Session, google_configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db.execute(update(User).where(User.id == user.id).values(is_verified=True))
    db.commit()
    monkeypatch.setattr(google, "fetch_user_info", lambda code: _fake_info(email=user.email, sub="sub-xyz"))
    res = _callback(client)
    assert "/auth/callback#" in res.headers["location"]
    linked = db.scalar(select(User).where(User.id == user.id))
    assert linked is not None
    assert linked.oauth_provider == "google"
    assert linked.oauth_id == "sub-xyz"
    assert linked.is_verified is True
    assert db.scalar(select(User).where(User.email == user.email)) is linked  # no duplicate account
    # password login still works for the linked account
    assert (
        client.post(f"{API}/login", json={"email": user.email, "password": user.password}).status_code == 200
    )


def test_google_link_to_unverified_account_drops_password_and_sessions(
    client: TestClient, user: AuthUser, db: Session, google_configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    # ``user`` registered with email/password and never verified the address (attacker pre-registration).
    monkeypatch.setattr(google, "fetch_user_info", lambda code: _fake_info(email=user.email, sub="sub-real"))
    res = _callback(client)
    assert "/auth/callback#" in res.headers["location"]
    db.expire_all()
    linked = db.scalar(select(User).where(User.id == user.id))
    assert linked is not None and linked.hashed_password is None and linked.is_verified is True
    # the pre-registered password no longer works ...
    login = client.post(f"{API}/login", json={"email": user.email, "password": user.password})
    assert login.status_code == 401
    # ... and refresh tokens issued before the link are revoked
    assert client.post(f"{API}/refresh", json={"refresh_token": user.refresh_token}).status_code == 401


def test_google_callback_finds_by_oauth_id(
    client: TestClient, db: Session, google_configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db.add(User(email="old@example.com", oauth_provider="google", oauth_id="sub-keep", is_verified=True))
    db.commit()
    # Google now reports a different email for the same subject: still the same account.
    monkeypatch.setattr(
        google, "fetch_user_info", lambda code: _fake_info(email="new@example.com", sub="sub-keep")
    )
    res = _callback(client)
    assert "/auth/callback#" in res.headers["location"]
    assert db.scalar(select(User).where(User.email == "new@example.com")) is None


def test_google_callback_unverified_email_fails(
    client: TestClient, db: Session, google_configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(google, "fetch_user_info", lambda code: _fake_info(email_verified=False))
    res = _callback(client)
    assert res.headers["location"] == "http://localhost:5173/login?error=oauth_failed"
    assert db.scalar(select(User).where(User.email == "gina@example.com")) is None


def test_google_callback_inactive_account_fails(
    client: TestClient, db: Session, google_configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db.add(User(email="gina@example.com", is_active=False))
    db.commit()
    monkeypatch.setattr(google, "fetch_user_info", lambda code: _fake_info())
    assert _callback(client).headers["location"].endswith("/login?error=oauth_failed")


def test_google_callback_exchange_error(
    client: TestClient, google_configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(code: str) -> GoogleUserInfo:
        raise GoogleOAuthError("nope")

    monkeypatch.setattr(google, "fetch_user_info", boom)
    assert _callback(client).headers["location"].endswith("/login?error=oauth_failed")


def test_google_callback_unconfigured_fails(client: TestClient) -> None:
    assert _callback(client).headers["location"].endswith("/login?error=oauth_failed")


# ------------------------------------------------------------------- google.fetch_user_info (no network)


class _FakeHttpResponse:
    def __init__(self, payload: object, status: int = 200, bad_json: bool = False) -> None:
        self.payload = payload
        self.status = status
        self.bad_json = bad_json

    def raise_for_status(self) -> None:
        if self.status >= 400:
            import httpx

            raise httpx.HTTPStatusError("bad", request=httpx.Request("GET", "http://x"), response=None)  # type: ignore[arg-type]

    def json(self) -> object:
        if self.bad_json:
            raise ValueError("invalid json")
        return self.payload


class _FakeHttpClient:
    def __init__(self, token: _FakeHttpResponse, info: _FakeHttpResponse) -> None:
        self.token = token
        self.info = info
        self.calls: list[tuple[str, str]] = []

    def __call__(self, *args: object, **kwargs: object) -> _FakeHttpClient:
        return self

    def __enter__(self) -> _FakeHttpClient:
        return self

    def __exit__(self, *exc: object) -> None:
        return None

    def post(self, url: str, **kwargs: object) -> _FakeHttpResponse:
        self.calls.append(("POST", url))
        return self.token

    def get(self, url: str, **kwargs: object) -> _FakeHttpResponse:
        self.calls.append(("GET", url))
        return self.info


def _patch_httpx(
    monkeypatch: pytest.MonkeyPatch, token: _FakeHttpResponse, info: _FakeHttpResponse
) -> _FakeHttpClient:
    fake = _FakeHttpClient(token, info)
    monkeypatch.setattr(google.httpx, "Client", fake)
    return fake


def test_fetch_user_info_success(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = _patch_httpx(
        monkeypatch,
        _FakeHttpResponse({"access_token": "tok"}),
        _FakeHttpResponse({"sub": 123, "email": " Mixed@Case.com ", "email_verified": "true", "name": "M"}),
    )
    info = google.fetch_user_info("code")
    assert info == GoogleUserInfo(sub="123", email="mixed@case.com", email_verified=True, name="M")
    assert fake.calls == [("POST", google.GOOGLE_TOKEN_URL), ("GET", google.GOOGLE_USERINFO_URL)]


def test_fetch_user_info_missing_access_token(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_httpx(monkeypatch, _FakeHttpResponse({}), _FakeHttpResponse({}))
    with pytest.raises(GoogleOAuthError):
        google.fetch_user_info("code")


def test_fetch_user_info_http_error(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_httpx(monkeypatch, _FakeHttpResponse({}, status=400), _FakeHttpResponse({}))
    with pytest.raises(GoogleOAuthError):
        google.fetch_user_info("code")


def test_fetch_user_info_invalid_json(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_httpx(
        monkeypatch, _FakeHttpResponse({"access_token": "t"}), _FakeHttpResponse(None, bad_json=True)
    )
    with pytest.raises(GoogleOAuthError):
        google.fetch_user_info("code")


def test_fetch_user_info_missing_email(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_httpx(monkeypatch, _FakeHttpResponse({"access_token": "t"}), _FakeHttpResponse({"sub": "1"}))
    with pytest.raises(GoogleOAuthError):
        google.fetch_user_info("code")


def test_build_authorization_url_contains_state(google_configured: None) -> None:
    url = google.build_authorization_url("s123")
    query = parse_qs(urlparse(url).query)
    assert query["state"] == ["s123"]
    assert query["scope"] == ["openid email profile"]
    assert query["redirect_uri"] == [settings.GOOGLE_REDIRECT_URI]


# --------------------------------------------------------------------------- rate limiting


@pytest.fixture
def rate_limited() -> None:
    limiter.enabled = True
    limiter.reset()


def test_login_rate_limited_on_sixth_attempt(client: TestClient, rate_limited: None) -> None:
    body = {"email": "nobody@example.com", "password": "password123"}
    statuses = [client.post(f"{API}/login", json=body).status_code for _ in range(6)]
    assert statuses[:5] == [401] * 5
    assert statuses[5] == 429
    assert "detail" in client.post(f"{API}/login", json=body).json()


def test_register_rate_limited_on_sixth_attempt(client: TestClient, rate_limited: None) -> None:
    statuses = [
        client.post(
            f"{API}/register", json={"email": f"r{i}@example.com", "password": "password123"}
        ).status_code
        for i in range(6)
    ]
    assert statuses[:5] == [201] * 5
    assert statuses[5] == 429


def test_access_token_for_deleted_user_rejected(client: TestClient) -> None:
    token = create_access_token(424242)
    assert client.get(f"{API}/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
