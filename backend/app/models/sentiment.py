"""AI sentiment analysis results (one per response)."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import JSONType, enum_column_type
from app.models.enums import AnalysisStatus, SentimentLabel

if TYPE_CHECKING:
    from app.models.response import Response


class SentimentAnalysis(Base):
    """Sentiment, topics and summary extracted from a response."""

    __tablename__ = "sentiment_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    response_id: Mapped[int] = mapped_column(
        ForeignKey("responses.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    status: Mapped[AnalysisStatus] = mapped_column(
        enum_column_type(AnalysisStatus),
        default=AnalysisStatus.pending,
        server_default=AnalysisStatus.pending.value,
        index=True,
        nullable=False,
    )
    label: Mapped[SentimentLabel | None] = mapped_column(
        enum_column_type(SentimentLabel), index=True, nullable=True
    )
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    # list[str] of lowercased topics
    topics: Mapped[list[Any]] = mapped_column(
        JSONType, default=list, server_default=text("'[]'"), nullable=False
    )
    summary: Mapped[str | None] = mapped_column(String(300), nullable=True)
    model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    analyzed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # When the row was last (re-)queued for analysis; NULL means "queued at created_at".
    queued_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    response: Mapped[Response] = relationship(back_populates="sentiment")

    def __repr__(self) -> str:
        return f"<SentimentAnalysis id={self.id} response_id={self.response_id} status={self.status}>"
