"""Submitted form responses and their per-question answers."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import JSONType, enum_column_type
from app.models.enums import ResponseSource

if TYPE_CHECKING:
    from app.models.form import Form, Question
    from app.models.sentiment import SentimentAnalysis


class Response(Base):
    """One submission of a form by a respondent."""

    __tablename__ = "responses"
    __table_args__ = (Index("ix_responses_form_submitted", "form_id", "submitted_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    form_id: Mapped[int] = mapped_column(ForeignKey("forms.id", ondelete="CASCADE"), nullable=False)
    respondent_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    respondent_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    source: Mapped[ResponseSource] = mapped_column(
        enum_column_type(ResponseSource),
        default=ResponseSource.link,
        server_default=ResponseSource.link.value,
        nullable=False,
    )
    ip_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    form: Mapped[Form] = relationship(back_populates="responses")
    answers: Mapped[list[Answer]] = relationship(
        back_populates="response", cascade="all, delete-orphan", passive_deletes=True
    )
    sentiment: Mapped[SentimentAnalysis | None] = relationship(
        back_populates="response", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )

    def __repr__(self) -> str:
        return f"<Response id={self.id} form_id={self.form_id}>"


class Answer(Base):
    """A respondent's answer to a single question."""

    __tablename__ = "answers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    response_id: Mapped[int] = mapped_column(
        ForeignKey("responses.id", ondelete="CASCADE"), index=True, nullable=False
    )
    question_id: Mapped[int] = mapped_column(
        ForeignKey("questions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    value_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    value_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # list[str] of selected options for multiple_choice questions
    value_choices: Mapped[list[Any] | None] = mapped_column(JSONType, nullable=True)

    response: Mapped[Response] = relationship(back_populates="answers")
    question: Mapped[Question] = relationship(back_populates="answers")

    def __repr__(self) -> str:
        return f"<Answer id={self.id} response_id={self.response_id} question_id={self.question_id}>"
