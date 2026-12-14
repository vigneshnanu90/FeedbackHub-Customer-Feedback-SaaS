"""Form and question schemas, including all question validation rules from the contract."""

from typing import Self

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator

from app.models import QuestionType
from app.models.form import DEFAULT_THANK_YOU_MESSAGE
from app.schemas.user import UTCDateTime
from app.utils.urls import public_form_url

CHOICE_TYPES = frozenset({QuestionType.single_choice, QuestionType.multiple_choice})
MIN_CHOICES = 2
MAX_CHOICES = 20
MAX_CHOICE_LENGTH = 100
MIN_SCALE_MAX = 3
MAX_SCALE_MAX = 10
DEFAULT_SCALE_MAX = 5
MIN_QUESTIONS = 1
MAX_QUESTIONS = 50
MAX_DESCRIPTION_LENGTH = 5000


def _blank_to_none(value: str | None) -> str | None:
    """Strip whitespace; empty strings become None."""
    if value is None:
        return None
    value = value.strip()
    return value or None


class QuestionIn(BaseModel):
    """A question as submitted by the form builder.

    ``id`` refers to an existing question of the same form (kept/updated on PUT);
    omit it for new questions.
    """

    id: int | None = None
    type: QuestionType
    label: str = Field(min_length=1, max_length=300)
    help_text: str | None = Field(default=None, max_length=500)
    is_required: bool = False
    choices: list[str] | None = None
    scale_max: int | None = None

    @field_validator("label", mode="before")
    @classmethod
    def _strip_label(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("help_text")
    @classmethod
    def _strip_help(cls, value: str | None) -> str | None:
        return _blank_to_none(value)

    @model_validator(mode="after")
    def _validate_type_rules(self) -> Self:
        """Enforce per-type rules for ``choices`` and ``scale_max``."""
        if self.type in CHOICE_TYPES:
            self.choices = _validate_choices(self.choices)
        elif self.choices:
            raise ValueError(f"choices must be null for {self.type} questions")
        else:
            self.choices = None

        if self.type == QuestionType.rating:
            if self.scale_max is None:
                self.scale_max = DEFAULT_SCALE_MAX
            if not MIN_SCALE_MAX <= self.scale_max <= MAX_SCALE_MAX:
                raise ValueError(f"scale_max must be between {MIN_SCALE_MAX} and {MAX_SCALE_MAX}")
        elif self.scale_max is not None:
            raise ValueError(f"scale_max must be null for {self.type} questions")
        return self


def _validate_choices(choices: list[str] | None) -> list[str]:
    """Return cleaned choices: 2-20 unique, non-empty strings of at most 100 characters."""
    if not choices:
        raise ValueError(f"choice questions need between {MIN_CHOICES} and {MAX_CHOICES} choices")
    cleaned = [choice.strip() for choice in choices]
    if any(not choice for choice in cleaned):
        raise ValueError("choices must not be empty")
    if any(len(choice) > MAX_CHOICE_LENGTH for choice in cleaned):
        raise ValueError(f"each choice must be at most {MAX_CHOICE_LENGTH} characters")
    if len(set(cleaned)) != len(cleaned):
        raise ValueError("choices must be unique")
    if not MIN_CHOICES <= len(cleaned) <= MAX_CHOICES:
        raise ValueError(f"choice questions need between {MIN_CHOICES} and {MAX_CHOICES} choices")
    return cleaned


class QuestionOut(BaseModel):
    """A stored question."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    type: QuestionType
    label: str
    help_text: str | None
    is_required: bool
    choices: list[str] | None
    scale_max: int | None
    position: int


class FormCreate(BaseModel):
    """Body of ``POST /forms`` (and ``PUT /forms/{id}``, full-replace semantics)."""

    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=MAX_DESCRIPTION_LENGTH)
    thank_you_message: str = Field(default=DEFAULT_THANK_YOU_MESSAGE, max_length=500, validate_default=True)
    questions: list[QuestionIn] = Field(min_length=MIN_QUESTIONS, max_length=MAX_QUESTIONS)

    @field_validator("title", mode="before")
    @classmethod
    def _strip_title(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("description")
    @classmethod
    def _strip_description(cls, value: str | None) -> str | None:
        return _blank_to_none(value)

    @field_validator("thank_you_message", mode="before")
    @classmethod
    def _default_thank_you(cls, value: str | None) -> str:  # None/blank -> default
        return _blank_to_none(value) or DEFAULT_THANK_YOU_MESSAGE

    @model_validator(mode="after")
    def _unique_question_ids(self) -> Self:
        """The same existing question id may appear at most once."""
        ids = [q.id for q in self.questions if q.id is not None]
        if len(ids) != len(set(ids)):
            raise ValueError("question ids must be unique")
        return self


class FormUpdate(FormCreate):
    """Body of ``PUT /forms/{id}`` - identical to FormCreate, full replace of the question list."""


class FormStatusUpdate(BaseModel):
    """Body of ``PATCH /forms/{id}/status``."""

    is_active: bool


class FormOut(BaseModel):
    """Full form representation including its ordered questions."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    slug: str
    thank_you_message: str
    logo_url: str | None
    is_active: bool
    created_at: UTCDateTime
    updated_at: UTCDateTime
    questions: list[QuestionOut]

    @computed_field  # type: ignore[prop-decorator]
    @property
    def public_url(self) -> str:
        """Respondent-facing URL of the form."""
        return public_form_url(self.slug)


class FormSummary(BaseModel):
    """Form list item with aggregate counts."""

    id: int
    title: str
    description: str | None
    slug: str
    is_active: bool
    created_at: UTCDateTime
    updated_at: UTCDateTime
    question_count: int
    response_count: int
    avg_sentiment_score: float | None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def public_url(self) -> str:
        """Respondent-facing URL of the form."""
        return public_form_url(self.slug)
