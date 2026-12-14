"""Sentiment analysis schemas."""

from datetime import UTC, datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.models import AnalysisStatus, SentimentLabel


def ensure_utc(value: datetime | None) -> datetime | None:
    """Attach UTC to naive datetimes (SQLite returns naive values) so JSON always carries a timezone."""
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


UTCDateTime = Annotated[datetime, AfterValidator(ensure_utc)]
"""A datetime that is always serialized with a timezone (naive values are treated as UTC)."""


class SentimentOut(BaseModel):
    """AI sentiment analysis of a single response."""

    model_config = ConfigDict(from_attributes=True)

    status: AnalysisStatus
    label: SentimentLabel | None = None
    score: float | None = None
    confidence: float | None = None
    topics: list[str] = Field(default_factory=list)
    summary: str | None = None
    model: str | None = None
    error: str | None = None
    analyzed_at: UTCDateTime | None = None


class QueuedOut(BaseModel):
    """Number of analyses queued for (re-)processing."""

    queued: int
