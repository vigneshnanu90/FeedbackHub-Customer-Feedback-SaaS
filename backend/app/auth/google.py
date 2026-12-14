"""Google OAuth 2.0 / OpenID Connect helpers (authorization-code flow via httpx)."""

import logging
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
GOOGLE_SCOPE = "openid email profile"
HTTP_TIMEOUT_SECONDS = 10.0


class GoogleOAuthError(Exception):
    """Raised when the code exchange or userinfo lookup fails or returns unusable data."""


@dataclass(frozen=True)
class GoogleUserInfo:
    """The subset of Google's OIDC userinfo we rely on."""

    sub: str
    email: str
    email_verified: bool
    name: str | None


def build_authorization_url(state: str) -> str:
    """Return the Google consent-screen URL for the configured client, carrying ``state``."""
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": GOOGLE_SCOPE,
        "state": state,
        "access_type": "online",
        "prompt": "select_account",
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def fetch_user_info(code: str) -> GoogleUserInfo:
    """Exchange an authorization ``code`` for tokens and fetch the user's OIDC profile.

    Raises:
        GoogleOAuthError: on any HTTP/network failure or malformed payload.
    """
    try:
        with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS) as client:
            token_resp = client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                    "grant_type": "authorization_code",
                },
                headers={"Accept": "application/json"},
            )
            token_resp.raise_for_status()
            access_token = token_resp.json().get("access_token")
            if not access_token:
                raise GoogleOAuthError("Google token response did not include an access token")

            info_resp = client.get(GOOGLE_USERINFO_URL, headers={"Authorization": f"Bearer {access_token}"})
            info_resp.raise_for_status()
            data = info_resp.json()
    except httpx.HTTPError as exc:
        logger.warning("Google OAuth HTTP error: %s", exc)
        raise GoogleOAuthError("Google OAuth request failed") from exc
    except ValueError as exc:  # invalid JSON
        raise GoogleOAuthError("Google returned an invalid response") from exc

    sub = data.get("sub")
    email = data.get("email")
    if not sub or not email:
        raise GoogleOAuthError("Google userinfo is missing sub or email")
    email_verified = data.get("email_verified") in (True, "true")
    return GoogleUserInfo(
        sub=str(sub),
        email=str(email).strip().lower(),
        email_verified=email_verified,
        name=data.get("name"),
    )
