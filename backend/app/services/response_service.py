"""Public submission handling and the authenticated responses inbox."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from sqlalchemy import DateTime, Select, func, literal, or_, select
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.sql.compiler import SQLCompiler
from sqlalchemy.sql.functions import FunctionElement

from app.auth.security import hash_ip
from app.exceptions import AppException, BadRequestError, GoneError, NotFoundError
from app.models import (
    AnalysisStatus,
    Answer,
    Form,
    Question,
    QuestionType,
    Response,
    ResponseSource,
    SentimentAnalysis,
    SentimentLabel,
    User,
)
from app.schemas.common import PaginationParams
from app.schemas.response import (
    AnswerIn,
    AnswerOut,
    PublicSubmission,
    ResponseDetail,
    ResponseSummary,
)
from app.schemas.sentiment import SentimentOut

logger = logging.getLogger(__name__)

FORM_CLOSED_MESSAGE = "This form is no longer accepting responses"
USER_AGENT_MAX = 300
EXCERPT_MAX = 200
TEXT_LIMITS = {QuestionType.short_text: 500, QuestionType.long_text: 5000}
TEXT_TYPES = set(TEXT_LIMITS)
DEFAULT_SCALE_MAX = 5


class AnswerValidationError(AppException):
    """422 - a submitted answer is invalid. The message names the offending question."""

    def __init__(self, message: str) -> None:
        super().__init__(message, "VALIDATION_ERROR", 422)


# --------------------------------------------------------------------------- public


def get_public_form(db: Session, slug: str) -> Form:
    """Return the form for ``slug`` with questions loaded; 404 if unknown, 410 if closed."""
    form = db.scalar(select(Form).where(Form.slug == slug).options(selectinload(Form.questions)))
    if form is None:
        raise NotFoundError("Form")
    if not form.is_active:
        raise GoneError(FORM_CLOSED_MESSAGE)
    return form


def _validate_answer(question: Question, answer: AnswerIn) -> Answer | None:
    """Validate one answer against its question. Returns an unsaved Answer, or None when empty."""
    label = question.label
    qtype = question.type

    if qtype in (QuestionType.rating, QuestionType.nps):
        value = answer.value_number
        if value is None:
            return None
        low, high = (1, question.scale_max or DEFAULT_SCALE_MAX) if qtype == QuestionType.rating else (0, 10)
        if not low <= value <= high:
            raise AnswerValidationError(f"Answer to '{label}' must be between {low} and {high}")
        return Answer(question_id=question.id, value_number=value)

    if qtype in TEXT_TYPES:
        text = (answer.value_text or "").strip()
        if not text:
            return None
        limit = TEXT_LIMITS[qtype]
        if len(text) > limit:
            raise AnswerValidationError(f"Answer to '{label}' must be at most {limit} characters")
        return Answer(question_id=question.id, value_text=text)

    choices = list(question.choices or [])
    if qtype == QuestionType.single_choice:
        selected = (answer.value_text or "").strip()
        if not selected:
            return None
        if selected not in choices:
            raise AnswerValidationError(f"Answer to '{label}' must be one of the available options")
        return Answer(question_id=question.id, value_text=selected)

    # multiple_choice
    picked = list(dict.fromkeys(c.strip() for c in (answer.value_choices or []) if c and c.strip()))
    if not picked:
        return None
    invalid = [c for c in picked if c not in choices]
    if invalid:
        raise AnswerValidationError(f"Answer to '{label}' contains an invalid option: '{invalid[0]}'")
    return Answer(question_id=question.id, value_choices=picked)


def validate_answers(form: Form, answers: list[AnswerIn]) -> list[Answer]:
    """Validate a submission's answers against the form's questions (422 on any problem)."""
    questions = {q.id: q for q in form.questions}
    seen: set[int] = set()
    result: list[Answer] = []
    for answer_in in answers:
        question = questions.get(answer_in.question_id)
        if question is None:
            raise AnswerValidationError(f"Unknown question id {answer_in.question_id}")
        if answer_in.question_id in seen:
            raise AnswerValidationError(f"Duplicate answer for '{question.label}'")
        seen.add(answer_in.question_id)
        answer = _validate_answer(question, answer_in)
        if answer is not None:
            result.append(answer)

    answered = {a.question_id for a in result}
    for question in form.questions:
        if question.is_required and question.id not in answered:
            raise AnswerValidationError(f"'{question.label}' is required")
    return result


def source_from_param(src: str | None) -> ResponseSource:
    """Map the ``src`` query parameter to a response source (``qr`` → qr, anything else → link)."""
    return ResponseSource.qr if (src or "").strip().lower() == "qr" else ResponseSource.link


def create_response(
    db: Session,
    form: Form,
    submission: PublicSubmission,
    *,
    source: ResponseSource,
    client_ip: str | None,
    user_agent: str | None,
) -> Response:
    """Validate and persist a response, its answers and a pending sentiment row in one transaction."""
    answers = validate_answers(form, submission.answers)
    response = Response(
        form_id=form.id,
        respondent_name=submission.respondent_name,
        respondent_email=str(submission.respondent_email) if submission.respondent_email else None,
        source=source,
        ip_hash=hash_ip(client_ip),
        user_agent=user_agent[:USER_AGENT_MAX] if user_agent else None,
        answers=answers,
        sentiment=SentimentAnalysis(status=AnalysisStatus.pending, topics=[]),
    )
    db.add(response)
    db.commit()
    db.refresh(response)
    logger.info("Response %s submitted to form %s (source=%s)", response.id, form.id, source)
    return response


# --------------------------------------------------------------------------- inbox


@dataclass(slots=True)
class ResponseFilters:
    """Inbox filters (all optional)."""

    sentiment: str | None = None
    source: ResponseSource | None = None
    min_rating: int | None = None
    max_rating: int | None = None
    date_from: date | None = None
    date_to: date | None = None
    q: str | None = None


def day_start(day: date) -> datetime:
    """Return midnight UTC at the start of ``day``."""
    return datetime.combine(day, time.min, tzinfo=UTC)


class comparable_ts(FunctionElement[datetime]):  # noqa: N801 - SQL function style name
    """A timestamp expression that compares chronologically on every backend.

    SQLite stores datetimes as text in mixed formats (``2026-01-02 00:00:00`` from
    ``CURRENT_TIMESTAMP`` vs ``2026-01-02 00:00:00.000000`` from Python binds), which makes plain
    string comparison wrong at exact second boundaries. On SQLite both sides are wrapped in
    ``datetime(...)`` to normalize them; on PostgreSQL the expression is rendered unchanged.
    """

    type = DateTime(timezone=True)
    name = "comparable_ts"
    inherit_cache = True


@compiles(comparable_ts)
def _compile_comparable_ts(element: comparable_ts, compiler: SQLCompiler, **kw: Any) -> str:
    return str(compiler.process(element.clauses, **kw))


@compiles(comparable_ts, "sqlite")
def _compile_comparable_ts_sqlite(element: comparable_ts, compiler: SQLCompiler, **kw: Any) -> str:
    return f"datetime({compiler.process(element.clauses, **kw)})"


def _ts_bound(value: datetime) -> comparable_ts:
    return comparable_ts(literal(value, DateTime(timezone=True)))


def submitted_in_range(date_from: date | None, date_to: date | None) -> list[Any]:
    """SQL conditions restricting ``Response.submitted_at`` to an inclusive UTC date range.

    ``date_to`` of ``date.max`` (9999-12-31) means "no upper bound" instead of overflowing.
    """
    conditions: list[Any] = []
    submitted = comparable_ts(Response.submitted_at)
    if date_from is not None:
        conditions.append(submitted >= _ts_bound(day_start(date_from)))
    if date_to is not None and date_to < date.max:
        conditions.append(submitted < _ts_bound(day_start(date_to + timedelta(days=1))))
    return conditions


def validate_filters(filters: ResponseFilters) -> None:
    """Reject contradictory ranges with 400."""
    if filters.date_from and filters.date_to and filters.date_from > filters.date_to:
        raise BadRequestError("date_from must be on or before date_to")
    if (
        filters.min_rating is not None
        and filters.max_rating is not None
        and filters.min_rating > filters.max_rating
    ):
        raise BadRequestError("min_rating must be less than or equal to max_rating")


def _filter_conditions(form_id: int, filters: ResponseFilters) -> list[Any]:
    conditions: list[Any] = [Response.form_id == form_id]
    # Every filter subquery is joined to Response and scoped to this form so it only ever
    # touches the current tenant's rows (and stays index-friendly on large tables).
    in_form = Response.form_id == form_id

    if filters.sentiment:
        scoped_sentiment = select(SentimentAnalysis.response_id).join(
            Response, SentimentAnalysis.response_id == Response.id
        )
        if filters.sentiment in {label.value for label in SentimentLabel}:
            matching = scoped_sentiment.where(
                in_form,
                SentimentAnalysis.status == AnalysisStatus.completed,
                SentimentAnalysis.label == SentimentLabel(filters.sentiment),
            )
        else:
            matching = scoped_sentiment.where(
                in_form, SentimentAnalysis.status == AnalysisStatus(filters.sentiment)
            )
        conditions.append(Response.id.in_(matching))

    if filters.source is not None:
        conditions.append(Response.source == filters.source)

    if filters.min_rating is not None or filters.max_rating is not None:
        rated = (
            select(Answer.response_id)
            .join(Question, Answer.question_id == Question.id)
            .join(Response, Answer.response_id == Response.id)
            .where(in_form, Question.type == QuestionType.rating, Answer.value_number.is_not(None))
        )
        if filters.min_rating is not None:
            rated = rated.where(Answer.value_number >= filters.min_rating)
        if filters.max_rating is not None:
            rated = rated.where(Answer.value_number <= filters.max_rating)
        conditions.append(Response.id.in_(rated))

    conditions.extend(submitted_in_range(filters.date_from, filters.date_to))

    if filters.q and filters.q.strip():
        needle = filters.q.strip().lower()
        text_match = (
            select(Answer.response_id)
            .join(Response, Answer.response_id == Response.id)
            .where(in_form, func.lower(Answer.value_text).contains(needle, autoescape=True))
        )
        conditions.append(
            or_(
                func.lower(Response.respondent_name).contains(needle, autoescape=True),
                func.lower(Response.respondent_email).contains(needle, autoescape=True),
                Response.id.in_(text_match),
            )
        )
    return conditions


def _with_details(stmt: Select[Any]) -> Select[Any]:
    return stmt.options(
        selectinload(Response.answers).selectinload(Answer.question),
        selectinload(Response.sentiment),
    )


def list_responses(
    db: Session, form: Form, filters: ResponseFilters, pagination: PaginationParams
) -> tuple[list[Response], int]:
    """Return one page of a form's responses (newest first) plus the total matching count.

    Raises:
        BadRequestError: if ``date_from > date_to`` or ``min_rating > max_rating``.
    """
    validate_filters(filters)
    conditions = _filter_conditions(form.id, filters)
    total = db.scalar(select(func.count(Response.id)).where(*conditions)) or 0
    stmt = (
        _with_details(select(Response).where(*conditions))
        .order_by(Response.submitted_at.desc(), Response.id.desc())
        .offset(pagination.offset)
        .limit(pagination.limit)
    )
    return list(db.scalars(stmt).all()), total


def get_response_detail(db: Session, response_id: int, user: User) -> Response:
    """Return an owned response with answers, questions, sentiment and form loaded (else 404)."""
    stmt = _with_details(
        select(Response)
        .join(Form, Response.form_id == Form.id)
        .where(Response.id == response_id, Form.user_id == user.id)
    ).options(selectinload(Response.form))
    response = db.scalar(stmt)
    if response is None:
        raise NotFoundError("Response")
    return response


def delete_response(db: Session, response: Response) -> None:
    """Delete a response (answers and sentiment cascade)."""
    db.delete(response)
    db.commit()
    logger.info("Response %s deleted", response.id)


# --------------------------------------------------------------------------- serialization


def _sorted_answers(response: Response) -> list[Answer]:
    return sorted(
        (a for a in response.answers if a.question is not None),
        key=lambda a: (a.question.position, a.question_id),
    )


def _excerpt(text: str) -> str:
    text = " ".join(text.split())
    return text if len(text) <= EXCERPT_MAX else text[: EXCERPT_MAX - 1].rstrip() + "…"


def build_summary_fields(response: Response) -> dict[str, Any]:
    """Compute the ResponseSummary fields of a response (answers + questions + sentiment loaded)."""
    rating: int | None = None
    rating_max: int | None = None
    nps: int | None = None
    excerpt: str | None = None
    for answer in _sorted_answers(response):
        qtype = answer.question.type
        if qtype == QuestionType.rating and rating is None and answer.value_number is not None:
            rating = answer.value_number
            rating_max = answer.question.scale_max or DEFAULT_SCALE_MAX
        elif qtype == QuestionType.nps and nps is None and answer.value_number is not None:
            nps = answer.value_number
        elif qtype in TEXT_TYPES and excerpt is None and answer.value_text and answer.value_text.strip():
            excerpt = _excerpt(answer.value_text)
    return {
        "id": response.id,
        "form_id": response.form_id,
        "respondent_name": response.respondent_name,
        "respondent_email": response.respondent_email,
        "source": response.source,
        "submitted_at": response.submitted_at,
        "rating": rating,
        "rating_max": rating_max,
        "nps": nps,
        "excerpt": excerpt,
        "sentiment": SentimentOut.model_validate(response.sentiment) if response.sentiment else None,
    }


def to_summary(response: Response) -> ResponseSummary:
    """Serialize a response for the inbox list."""
    return ResponseSummary(**build_summary_fields(response))


def to_detail(response: Response) -> ResponseDetail:
    """Serialize a response with all answers (ordered by question position) and its form title."""
    answers = [
        AnswerOut(
            question_id=a.question_id,
            question_label=a.question.label,
            question_type=a.question.type,
            scale_max=a.question.scale_max,
            value_text=a.value_text,
            value_number=a.value_number,
            value_choices=a.value_choices,
        )
        for a in _sorted_answers(response)
    ]
    return ResponseDetail(**build_summary_fields(response), form_title=response.form.title, answers=answers)
