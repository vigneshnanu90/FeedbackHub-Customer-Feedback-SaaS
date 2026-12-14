"""Feedback forms and their questions."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text, false, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import JSONType, TimestampMixin, enum_column_type
from app.models.enums import QuestionType

if TYPE_CHECKING:
    from app.models.response import Answer, Response
    from app.models.user import User

DEFAULT_THANK_YOU_MESSAGE = "Thanks for your feedback!"


class Form(TimestampMixin, Base):
    """A feedback form owned by a user and shared via a public slug."""

    __tablename__ = "forms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    slug: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    thank_you_message: Mapped[str] = mapped_column(
        String(500),
        default=DEFAULT_THANK_YOU_MESSAGE,
        server_default=DEFAULT_THANK_YOU_MESSAGE,
        nullable=False,
    )
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true(), nullable=False)

    owner: Mapped[User] = relationship(back_populates="forms")
    questions: Mapped[list[Question]] = relationship(
        back_populates="form",
        order_by="Question.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    responses: Mapped[list[Response]] = relationship(
        back_populates="form",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    def __repr__(self) -> str:
        return f"<Form id={self.id} slug={self.slug!r}>"


class Question(Base):
    """A single question within a form, ordered by `position`."""

    __tablename__ = "questions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    form_id: Mapped[int] = mapped_column(
        ForeignKey("forms.id", ondelete="CASCADE"), index=True, nullable=False
    )
    type: Mapped[QuestionType] = mapped_column(enum_column_type(QuestionType), nullable=False)
    label: Mapped[str] = mapped_column(String(300), nullable=False)
    help_text: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_required: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), nullable=False)
    # list[str] of options for single_choice / multiple_choice questions
    choices: Mapped[list[Any] | None] = mapped_column(JSONType, nullable=True)
    # rating questions only: upper bound of the 1..scale_max scale (3-10, default 5)
    scale_max: Mapped[int | None] = mapped_column(Integer, nullable=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    form: Mapped[Form] = relationship(back_populates="questions")
    answers: Mapped[list[Answer]] = relationship(
        back_populates="question", cascade="all, delete-orphan", passive_deletes=True
    )

    def __repr__(self) -> str:
        return f"<Question id={self.id} form_id={self.form_id} type={self.type}>"
