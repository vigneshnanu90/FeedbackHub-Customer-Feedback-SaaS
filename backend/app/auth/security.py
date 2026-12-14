"""Password hashing (bcrypt), JWT access tokens (PyJWT) and token/IP hashing helpers."""

import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from app.config import settings

logger = logging.getLogger(__name__)

BCRYPT_MAX_BYTES = 72
ACCESS_TOKEN_TYPE = "access"


def _password_bytes(password: str) -> bytes:
    """Encode a password as UTF-8 and truncate to bcrypt's 72-byte limit.

    bcrypt>=4.1 raises on inputs longer than 72 bytes, so hash and verify both
    truncate identically. Schemas cap passwords at 128 characters.
    """
    return password.encode("utf-8")[:BCRYPT_MAX_BYTES]


def hash_password(password: str) -> str:
    """Return a bcrypt hash (utf-8 string) of ``password``."""
    return bcrypt.hashpw(_password_bytes(password), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed_password: str | None) -> bool:
    """Check ``password`` against a stored bcrypt hash. Returns False for missing/invalid hashes."""
    if not hashed_password:
        return False
    try:
        return bcrypt.checkpw(_password_bytes(password), hashed_password.encode("utf-8"))
    except ValueError:
        logger.warning("Stored password hash is malformed")
        return False


def create_access_token(user_id: int, expires_delta: timedelta | None = None) -> str:
    """Create a signed JWT access token with claims ``sub`` (str user id), ``type``, ``iat``, ``exp``."""
    now = datetime.now(UTC)
    expire = now + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    payload = {"sub": str(user_id), "type": ACCESS_TOKEN_TYPE, "iat": now, "exp": expire}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str) -> int | None:
    """Decode and validate an access token. Returns the user id, or None if invalid/expired/wrong type."""
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["sub", "exp", "type"]},
        )
    except jwt.PyJWTError:
        return None
    if payload.get("type") != ACCESS_TOKEN_TYPE:
        return None
    try:
        return int(payload["sub"])
    except (TypeError, ValueError):
        return None


def generate_refresh_token() -> str:
    """Generate an opaque, URL-safe refresh token (store only its hash)."""
    return secrets.token_urlsafe(48)


def hash_token(token: str) -> str:
    """Return the SHA-256 hex digest (64 chars) of a token, for DB storage/lookup."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hash_ip(ip: str | None) -> str | None:
    """Return a salted SHA-256 hex digest of a client IP, or None when the IP is unknown."""
    if not ip:
        return None
    return hashlib.sha256(f"{settings.IP_HASH_SALT}{ip}".encode()).hexdigest()
