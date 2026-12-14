"""Account registration, password/OAuth sign-in and refresh-token rotation."""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth.google import GoogleUserInfo
from app.auth.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.config import settings
from app.exceptions import ConflictError, UnauthorizedError
from app.models import RefreshToken, User
from app.schemas.auth import RegisterRequest, TokenPair
from app.schemas.user import UserUpdate

logger = logging.getLogger(__name__)

GOOGLE_PROVIDER = "google"
INVALID_CREDENTIALS = "Invalid email or password"
INVALID_REFRESH = "Invalid or expired refresh token"

_dummy_password_hash: str | None = None


def _get_dummy_hash() -> str:
    """A bcrypt hash used to equalize login timing when the email is unknown (computed once)."""
    global _dummy_password_hash
    if _dummy_password_hash is None:
        _dummy_password_hash = hash_password("dummy-password-for-timing-equalization")
    return _dummy_password_hash


def revoke_all_refresh_tokens(db: Session, user_id: int) -> None:
    """Mark every active refresh token of ``user_id`` revoked (does not commit)."""
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked.is_(False))
        .values(revoked=True)
        .execution_options(synchronize_session=False)
    )


def _as_utc(value: datetime) -> datetime:
    """SQLite returns naive datetimes; interpret them as UTC."""
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def issue_tokens(db: Session, user: User) -> TokenPair:
    """Create an access token and a new persisted (hashed) refresh token for ``user``; commits."""
    refresh_token = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(refresh_token),
            expires_at=datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        )
    )
    db.commit()
    return TokenPair(access_token=create_access_token(user.id), refresh_token=refresh_token)


def get_user_by_email(db: Session, email: str) -> User | None:
    """Look up a user by (lowercased) email."""
    return db.scalar(select(User).where(User.email == email.strip().lower()))


def register(db: Session, data: RegisterRequest) -> TokenPair:
    """Create a password account and sign it in.

    Raises:
        ConflictError: if the email is already registered.
    """
    if get_user_by_email(db, data.email) is not None:
        raise ConflictError("An account with this email already exists")
    user = User(
        email=data.email,
        hashed_password=hash_password(data.password),
        full_name=data.full_name,
        company_name=data.company_name,
    )
    db.add(user)
    db.flush()
    logger.info("Registered user id=%s", user.id)
    return issue_tokens(db, user)


def login(db: Session, email: str, password: str) -> TokenPair:
    """Verify credentials and issue tokens.

    Raises:
        UnauthorizedError: for unknown emails, wrong passwords, OAuth-only or inactive accounts.
    """
    user = get_user_by_email(db, email)
    if user is None:
        # Run a bcrypt check anyway so response time does not reveal whether the email exists.
        verify_password(password, _get_dummy_hash())
        raise UnauthorizedError(INVALID_CREDENTIALS)
    if not user.is_active or not verify_password(password, user.hashed_password):
        raise UnauthorizedError(INVALID_CREDENTIALS)
    return issue_tokens(db, user)


def refresh(db: Session, refresh_token: str) -> TokenPair:
    """Rotate a refresh token: atomically revoke the presented one and issue a fresh pair.

    The revoke is a single conditional ``UPDATE ... RETURNING`` so two concurrent requests
    cannot both rotate the same token. Presenting an already-revoked token is treated as
    token theft (reuse detection): every refresh token of that user is revoked.

    Raises:
        UnauthorizedError: if the token is unknown, revoked, expired or its user is inactive.
    """
    token_hash = hash_token(refresh_token)
    row = db.execute(
        update(RefreshToken)
        .where(RefreshToken.token_hash == token_hash, RefreshToken.revoked.is_(False))
        .values(revoked=True)
        .returning(RefreshToken.user_id, RefreshToken.expires_at)
        .execution_options(synchronize_session=False)
    ).first()
    if row is None:
        reused_owner = db.scalar(select(RefreshToken.user_id).where(RefreshToken.token_hash == token_hash))
        if reused_owner is not None:
            logger.warning("Refresh token reuse detected for user id=%s; revoking all sessions", reused_owner)
            revoke_all_refresh_tokens(db, reused_owner)
            db.commit()
        raise UnauthorizedError(INVALID_REFRESH)
    user_id, expires_at = row
    if _as_utc(expires_at) <= datetime.now(UTC):
        db.commit()
        raise UnauthorizedError(INVALID_REFRESH)
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        db.commit()
        raise UnauthorizedError(INVALID_REFRESH)
    return issue_tokens(db, user)


def logout(db: Session, refresh_token: str) -> None:
    """Revoke a refresh token. Idempotent: unknown or already-revoked tokens are ignored."""
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(refresh_token)))
    if stored is not None and not stored.revoked:
        stored.revoked = True
        db.commit()


def update_profile(db: Session, user: User, data: UserUpdate) -> User:
    """Apply the provided profile fields to ``user`` and return it."""
    for field in data.model_fields_set:
        setattr(user, field, getattr(data, field))
    db.commit()
    db.refresh(user)
    return user


def google_sign_in(db: Session, info: GoogleUserInfo) -> TokenPair:
    """Sign in (or sign up) a user from a verified Google profile.

    Lookup order: existing Google link by ``sub``, then account with the same email
    (which gets linked), else a new verified, password-less account.

    Raises:
        UnauthorizedError: if Google did not verify the email or the account is inactive.
    """
    if not info.email_verified:
        raise UnauthorizedError("Google account email is not verified")

    user = db.scalar(select(User).where(User.oauth_provider == GOOGLE_PROVIDER, User.oauth_id == info.sub))
    if user is None:
        user = get_user_by_email(db, info.email)
        if user is not None:
            if not user.is_verified:
                # Nobody ever proved control of this email for the password account. Someone may
                # have pre-registered it to hijack the real owner's future Google sign-in, so drop
                # the unverified password and kill any sessions it created before linking.
                user.hashed_password = None
                revoke_all_refresh_tokens(db, user.id)
                logger.info(
                    "Cleared unverified password and sessions for user id=%s before Google link", user.id
                )
            user.oauth_provider = GOOGLE_PROVIDER
            user.oauth_id = info.sub
            user.is_verified = True
            logger.info("Linked Google account to user id=%s", user.id)
        else:
            user = User(
                email=info.email,
                full_name=(info.name or None) and info.name[:120],
                oauth_provider=GOOGLE_PROVIDER,
                oauth_id=info.sub,
                is_verified=True,
            )
            db.add(user)
            db.flush()
            logger.info("Created user id=%s via Google sign-in", user.id)

    if not user.is_active:
        raise UnauthorizedError("Account is disabled")
    return issue_tokens(db, user)
