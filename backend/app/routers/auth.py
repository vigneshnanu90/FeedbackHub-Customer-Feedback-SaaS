"""Authentication endpoints: email/password, refresh-token rotation, profile and Google OAuth."""

import logging
import secrets
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.auth import google
from app.auth.dependencies import get_current_user
from app.config import settings
from app.database import get_db
from app.exceptions import AppException
from app.models import User
from app.rate_limit import limiter
from app.schemas.auth import LoginRequest, RefreshRequest, RegisterRequest, TokenPair
from app.schemas.user import UserOut, UserUpdate
from app.services import auth_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])

OAUTH_STATE_COOKIE = "oauth_state"
OAUTH_STATE_MAX_AGE = 600


def _frontend(path: str) -> str:
    """Absolute frontend URL for ``path``."""
    return f"{settings.FRONTEND_URL.rstrip('/')}{path}"


@router.post("/register", response_model=TokenPair, status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.RATE_LIMIT_AUTH)
def register(request: Request, data: RegisterRequest, db: Session = Depends(get_db)) -> TokenPair:
    """Create a password account and return a token pair (409 if the email is taken)."""
    return auth_service.register(db, data)


@router.post("/login", response_model=TokenPair)
@limiter.limit(settings.RATE_LIMIT_AUTH)
def login(request: Request, data: LoginRequest, db: Session = Depends(get_db)) -> TokenPair:
    """Sign in with email and password (401 ``Invalid email or password`` on failure)."""
    return auth_service.login(db, data.email, data.password)


@router.post("/refresh", response_model=TokenPair)
def refresh(data: RefreshRequest, db: Session = Depends(get_db)) -> TokenPair:
    """Exchange a refresh token for a new pair; the presented token is revoked (rotation)."""
    return auth_service.refresh(db, data.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def logout(data: RefreshRequest, db: Session = Depends(get_db)) -> Response:
    """Revoke a refresh token. Idempotent."""
    auth_service.logout(db, data.refresh_token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=UserOut)
def read_me(user: User = Depends(get_current_user)) -> User:
    """Return the authenticated user's profile."""
    return user


@router.put("/me", response_model=UserOut)
def update_me(
    data: UserUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> User:
    """Update the authenticated user's ``full_name`` / ``company_name``."""
    return auth_service.update_profile(db, user, data)


@router.get(
    "/google",
    response_class=RedirectResponse,
    status_code=status.HTTP_307_TEMPORARY_REDIRECT,
    responses={503: {"description": "Google sign-in is not configured"}},
)
def google_login() -> Response:
    """Redirect to Google's consent screen, binding a random ``state`` to an httponly cookie."""
    if not settings.google_oauth_enabled:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": "Google sign-in is not configured"},
        )
    state = secrets.token_urlsafe(32)
    response = RedirectResponse(
        google.build_authorization_url(state), status_code=status.HTTP_307_TEMPORARY_REDIRECT
    )
    response.set_cookie(
        OAUTH_STATE_COOKIE,
        state,
        max_age=OAUTH_STATE_MAX_AGE,
        httponly=True,
        samesite="lax",
        secure=settings.GOOGLE_REDIRECT_URI.startswith("https://"),
    )
    return response


@router.get("/google/callback", response_class=RedirectResponse, status_code=status.HTTP_302_FOUND)
def google_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> RedirectResponse:
    """Complete Google sign-in and redirect to the frontend with tokens in the URL fragment.

    Failures redirect to ``/login?error=oauth_state`` (state mismatch) or ``/login?error=oauth_failed``.
    """
    cookie_state = request.cookies.get(OAUTH_STATE_COOKIE)
    if not state or not cookie_state or not secrets.compare_digest(state, cookie_state):
        logger.info("Google OAuth state mismatch")
        target = _frontend("/login?error=oauth_state")
    elif not code or not settings.google_oauth_enabled:
        target = _frontend("/login?error=oauth_failed")
    else:
        try:
            info = google.fetch_user_info(code)
            tokens = auth_service.google_sign_in(db, info)
            fragment = urlencode({"access_token": tokens.access_token, "refresh_token": tokens.refresh_token})
            target = _frontend(f"/auth/callback#{fragment}")
        except (google.GoogleOAuthError, AppException) as exc:
            logger.warning("Google sign-in failed: %s", exc)
            db.rollback()
            target = _frontend("/login?error=oauth_failed")

    response = RedirectResponse(target, status_code=status.HTTP_302_FOUND)
    response.delete_cookie(OAUTH_STATE_COOKIE, httponly=True, samesite="lax")
    return response
