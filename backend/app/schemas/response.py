"""Schemas for public form access, response submission and the responses inbox."""

from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models import QuestionType, ResponseSource
from app.schemas.sentiment import SentimentOut, UTCDateTime


def _blank_to_none(value: Any) -> Any:
    """Treat empty / whitespace-only strings as missing values."""
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


class PublicQuestionOut(BaseModel):
    """A question as shown to respondents (same shape as the contract's ``QuestionOut``)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    type: QuestionType
    label: str
    help_text: str | None = None
    is_required: bool
    choices: list[str] | None = None
    scale_max: int | None = None
    position: int


class PublicForm(BaseModel):
    """Public, respondent-facing view of an active form."""

    model_config = ConfigDict(from_attributes=True)

    slug: str
    title: str
    description: str | None = None
    logo_url: str | None = None
    thank_you_message: str
    questions: list[PublicQuestionOut]


class AnswerIn(BaseModel):
    """One submitted answer. Which value field is used depends on the question type."""

    question_id: int
    value_text: str | None = Field(default=None, max_length=10000)
    value_number: int | None = None
    value_choices: list[str] | None = Field(default=None, max_length=50)


class PublicSubmission(BaseModel):
    """Body of ``POST /public/forms/{slug}/responses``."""

    respondent_name: str | None = Field(default=None, max_length=120)
    respondent_email: EmailStr | None = Field(default=None, max_length=255)
    answers: list[AnswerIn] = Field(default_factory=list, max_length=100)

    @field_validator("respondent_name", "respondent_email", mode="before")
    @classmethod
    def _strip_blank(cls, value: Any) -> Any:
        return _blank_to_none(value)


class SubmissionResult(BaseModel):
    """Returned after a successful public submission."""

    id: int
    thank_you_message: str


class AnswerOut(BaseModel):
    """An answer with its question context, for the response detail view."""

    question_id: int
    question_label: str
    question_type: QuestionType
    scale_max: int | None = None
    value_text: str | None = None
    value_number: int | None = None
    value_choices: list[str] | None = None


class ResponseSummary(BaseModel):
    """A response row in the inbox, with headline values extracted from its answers."""

    id: int
    form_id: int
    respondent_name: str | None = None
    respondent_email: str | None = None
    source: ResponseSource
    submitted_at: UTCDateTime
    rating: int | None = None
    rating_max: int | None = None
    nps: int | None = None
    excerpt: str | None = None
    sentiment: SentimentOut | None = None


class ResponseDetail(ResponseSummary):
    """Full response including every answer (ordered by question position)."""

    form_title: str
    answers: list[AnswerOut]
