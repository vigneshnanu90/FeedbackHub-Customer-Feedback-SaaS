"""Form CRUD business logic: listing with aggregates, creation, diff-based updates, duplication."""

import logging
from collections.abc import Sequence

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session, selectinload

from app.exceptions import AppException, ConflictError, NotFoundError
from app.models import AnalysisStatus, Answer, Form, Question, Response, SentimentAnalysis, User, utcnow
from app.schemas.form import FormCreate, FormSummary, FormUpdate, QuestionIn
from app.utils.slug import generate_slug

logger = logging.getLogger(__name__)

MAX_SLUG_ATTEMPTS = 10
COPY_SUFFIX = " (copy)"
TITLE_MAX_LENGTH = 200


class SlugGenerationError(AppException):
    """500 - could not find an unused slug (practically impossible with 36^10 slugs)."""

    def __init__(self) -> None:
        super().__init__("Could not generate a unique form link, please retry", "SLUG_COLLISION", 500)


def _unique_slug(db: Session) -> str:
    """Return a random slug not used by any form, retrying on collision."""
    for _ in range(MAX_SLUG_ATTEMPTS):
        slug = generate_slug()
        if not db.scalar(select(exists().where(Form.slug == slug))):
            return slug
        logger.warning("Slug collision on %s, retrying", slug)
    raise SlugGenerationError()


def _question_from_input(data: QuestionIn, position: int) -> Question:
    """Build a new Question ORM object from validated input."""
    return Question(
        type=data.type,
        label=data.label,
        help_text=data.help_text,
        is_required=data.is_required,
        choices=data.choices,
        scale_max=data.scale_max,
        position=position,
    )


def _load_owned_form(db: Session, form_id: int, user: User) -> Form:
    """Fetch an owned form with its questions eagerly loaded, else 404."""
    form = db.scalar(
        select(Form).options(selectinload(Form.questions)).where(Form.id == form_id, Form.user_id == user.id)
    )
    if form is None:
        raise NotFoundError("Form")
    return form


def list_forms(
    db: Session, user: User, *, offset: int, limit: int, search: str | None = None
) -> tuple[list[FormSummary], int]:
    """Return a page of the user's forms (newest first) with aggregate counts, plus the total count.

    Question/response counts and the average completed sentiment score come from grouped
    subqueries joined to the page query, so the list costs two queries regardless of size.
    """
    # Restrict every aggregate to the caller's own forms so the subqueries never scan other tenants.
    owned = select(Form.id).where(Form.user_id == user.id)
    question_counts = (
        select(Question.form_id, func.count(Question.id).label("question_count"))
        .where(Question.form_id.in_(owned))
        .group_by(Question.form_id)
        .subquery()
    )
    response_counts = (
        select(Response.form_id, func.count(Response.id).label("response_count"))
        .where(Response.form_id.in_(owned))
        .group_by(Response.form_id)
        .subquery()
    )
    sentiment_avgs = (
        select(Response.form_id, func.avg(SentimentAnalysis.score).label("avg_score"))
        .join(SentimentAnalysis, SentimentAnalysis.response_id == Response.id)
        .where(
            Response.form_id.in_(owned),
            SentimentAnalysis.status == AnalysisStatus.completed,
            SentimentAnalysis.score.is_not(None),
        )
        .group_by(Response.form_id)
        .subquery()
    )

    filters = [Form.user_id == user.id]
    if search and search.strip():
        filters.append(func.lower(Form.title).contains(search.strip().lower(), autoescape=True))

    total = db.scalar(select(func.count(Form.id)).where(*filters)) or 0
    rows = db.execute(
        select(
            Form,
            func.coalesce(question_counts.c.question_count, 0),
            func.coalesce(response_counts.c.response_count, 0),
            sentiment_avgs.c.avg_score,
        )
        .outerjoin(question_counts, question_counts.c.form_id == Form.id)
        .outerjoin(response_counts, response_counts.c.form_id == Form.id)
        .outerjoin(sentiment_avgs, sentiment_avgs.c.form_id == Form.id)
        .where(*filters)
        .order_by(Form.created_at.desc(), Form.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    items = [
        FormSummary(
            id=form.id,
            title=form.title,
            description=form.description,
            slug=form.slug,
            is_active=form.is_active,
            created_at=form.created_at,
            updated_at=form.updated_at,
            question_count=int(q_count),
            response_count=int(r_count),
            avg_sentiment_score=round(float(avg), 3) if avg is not None else None,
        )
        for form, q_count, r_count, avg in rows
    ]
    return items, int(total)


def get_form(db: Session, form_id: int, user: User) -> Form:
    """Return an owned form with questions, else raise NotFoundError."""
    return _load_owned_form(db, form_id, user)


def create_form(db: Session, user: User, data: FormCreate) -> Form:
    """Create a form with its questions and a unique public slug."""
    form = Form(
        user_id=user.id,
        title=data.title,
        description=data.description,
        thank_you_message=data.thank_you_message,
        slug=_unique_slug(db),
        questions=[_question_from_input(q, i) for i, q in enumerate(data.questions)],
    )
    db.add(form)
    db.commit()
    logger.info("User id=%s created form id=%s", user.id, form.id)
    return _load_owned_form(db, form.id, user)


def _questions_with_answers(db: Session, question_ids: Sequence[int]) -> set[int]:
    """Return the subset of ``question_ids`` that have at least one stored answer."""
    if not question_ids:
        return set()
    return set(db.scalars(select(Answer.question_id).where(Answer.question_id.in_(question_ids)).distinct()))


def update_form(db: Session, form_id: int, user: User, data: FormUpdate) -> Form:
    """Full-replace update of a form and its questions, diffing questions by id.

    - questions with an ``id`` of this form are updated in place (their answers are kept);
    - questions without ``id`` are created;
    - existing questions missing from the payload are deleted (answers cascade).

    Raises:
        NotFoundError: form not owned by ``user``.
        AppException(422): a question id does not belong to this form.
        ConflictError: changing the type of a question that already has answers.
    """
    form = _load_owned_form(db, form_id, user)
    existing = {q.id: q for q in form.questions}

    foreign_ids = [q.id for q in data.questions if q.id is not None and q.id not in existing]
    if foreign_ids:
        raise AppException(f"Question {foreign_ids[0]} does not belong to this form", "VALIDATION_ERROR", 422)

    type_changed = [q for q in data.questions if q.id is not None and existing[q.id].type != q.type]
    answered = _questions_with_answers(db, [q.id for q in type_changed if q.id is not None])
    for q in type_changed:
        if q.id in answered:
            raise ConflictError(
                f"Cannot change the type of question '{existing[q.id].label}' because it already has answers"
            )

    new_questions: list[Question] = []
    for position, q_in in enumerate(data.questions):
        if q_in.id is None:
            new_questions.append(_question_from_input(q_in, position))
            continue
        question = existing[q_in.id]
        question.type = q_in.type
        question.label = q_in.label
        question.help_text = q_in.help_text
        question.is_required = q_in.is_required
        question.choices = q_in.choices
        question.scale_max = q_in.scale_max
        question.position = position
        new_questions.append(question)

    form.title = data.title
    form.description = data.description
    form.thank_you_message = data.thank_you_message
    form.questions = new_questions  # questions left out are deleted (delete-orphan)
    form.updated_at = utcnow()
    db.commit()
    logger.info("User id=%s updated form id=%s", user.id, form.id)
    db.expire_all()
    return _load_owned_form(db, form_id, user)


def delete_form(db: Session, form_id: int, user: User) -> None:
    """Delete an owned form (questions, responses, answers and analyses cascade)."""
    form = _load_owned_form(db, form_id, user)
    db.delete(form)
    db.commit()
    logger.info("User id=%s deleted form id=%s", user.id, form_id)


def duplicate_form(db: Session, form_id: int, user: User) -> Form:
    """Copy an owned form and its questions (no responses) under a new slug, titled "<title> (copy)"."""
    source = _load_owned_form(db, form_id, user)
    title = source.title[: TITLE_MAX_LENGTH - len(COPY_SUFFIX)] + COPY_SUFFIX
    copy = Form(
        user_id=user.id,
        title=title,
        description=source.description,
        thank_you_message=source.thank_you_message,
        logo_url=source.logo_url,
        is_active=True,
        slug=_unique_slug(db),
        questions=[
            Question(
                type=q.type,
                label=q.label,
                help_text=q.help_text,
                is_required=q.is_required,
                choices=list(q.choices) if q.choices is not None else None,
                scale_max=q.scale_max,
                position=q.position,
            )
            for q in source.questions
        ],
    )
    db.add(copy)
    db.commit()
    logger.info("User id=%s duplicated form id=%s into id=%s", user.id, form_id, copy.id)
    return _load_owned_form(db, copy.id, user)


def set_status(db: Session, form_id: int, user: User, is_active: bool) -> Form:
    """Open (``is_active=True``) or close a form for new responses."""
    form = _load_owned_form(db, form_id, user)
    form.is_active = is_active
    db.commit()
    db.expire_all()
    return _load_owned_form(db, form_id, user)
