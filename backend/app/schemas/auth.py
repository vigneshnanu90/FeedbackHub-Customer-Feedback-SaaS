"""Authentication request/response schemas."""

from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator


def _normalize_email(value: str) -> str:
    """Emails are matched case-insensitively: store and compare them lowercased."""
    return value.strip().lower()


def _blank_to_none(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


class RegisterRequest(BaseModel):
    """Body of ``POST /auth/register``."""

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=120)
    company_name: str | None = Field(default=None, max_length=120)

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        return _normalize_email(value)

    @field_validator("full_name", "company_name")
    @classmethod
    def _optional_text(cls, value: str | None) -> str | None:
        return _blank_to_none(value)


class LoginRequest(BaseModel):
    """Body of ``POST /auth/login`` (JSON, not OAuth2 form data)."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        return _normalize_email(value)


class RefreshRequest(BaseModel):
    """Body of ``POST /auth/refresh`` and ``POST /auth/logout``."""

    refresh_token: str = Field(min_length=1, max_length=512)


class TokenPair(BaseModel):
    """Access + refresh token pair returned by every successful sign-in."""

    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
