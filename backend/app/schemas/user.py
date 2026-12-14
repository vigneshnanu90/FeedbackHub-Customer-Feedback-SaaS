"""User schemas and a shared UTC datetime type."""

from datetime import UTC, datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, field_validator


def ensure_utc(value: datetime) -> datetime:
    """Treat naive datetimes (SQLite drops tzinfo) as UTC and convert aware ones to UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


UTCDateTime = Annotated[datetime, AfterValidator(ensure_utc)]
"""Datetime that always serializes as an ISO 8601 string with a UTC offset."""


def _blank_to_none(value: str | None) -> str | None:
    """Strip surrounding whitespace and map empty strings to None."""
    if value is None:
        return None
    value = value.strip()
    return value or None


class UserOut(BaseModel):
    """Public representation of a user account."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str | None
    company_name: str | None
    is_active: bool
    is_verified: bool
    is_admin: bool
    oauth_provider: str | None
    created_at: UTCDateTime


class UserUpdate(BaseModel):
    """Profile fields the user may change. Omitted fields are left untouched; blank strings clear them."""

    full_name: str | None = Field(default=None, max_length=120)
    company_name: str | None = Field(default=None, max_length=120)

    @field_validator("full_name", "company_name")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        return _blank_to_none(value)
