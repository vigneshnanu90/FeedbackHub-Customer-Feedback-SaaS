"""String enums shared by models, schemas and services (StrEnum = str + Enum; str(member) is its value)."""

import enum


class QuestionType(enum.StrEnum):
    """Supported question types in a feedback form."""

    rating = "rating"
    nps = "nps"
    short_text = "short_text"
    long_text = "long_text"
    single_choice = "single_choice"
    multiple_choice = "multiple_choice"


class ResponseSource(enum.StrEnum):
    """How a respondent reached the form."""

    link = "link"
    qr = "qr"


class AnalysisStatus(enum.StrEnum):
    """Lifecycle state of a sentiment analysis."""

    pending = "pending"
    completed = "completed"
    failed = "failed"
    skipped = "skipped"


class SentimentLabel(enum.StrEnum):
    """Overall sentiment classification."""

    positive = "positive"
    neutral = "neutral"
    negative = "negative"
