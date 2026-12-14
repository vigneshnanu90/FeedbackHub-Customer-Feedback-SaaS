"""Dashboard analytics, scoped to the current user's forms.

All SQL here is portable between SQLite and PostgreSQL (see contract §0): day buckets use
``func.date`` normalized to ``YYYY-MM-DD`` strings, week roll-ups and topic counting happen in Python.
"""

from __future__ import annotations

import logging
import math
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal

from sqlalchemy import Float, and_, case, cast, func, select
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError, NotFoundError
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
from app.schemas.analytics import (
    DistributionItem,
    OverviewOut,
    QuestionStatsOut,
    SentimentCountsOut,
    SourcesOut,
    TopicItem,
    TopicsOut,
    TrendPoint,
    TrendsOut,
)
from app.services.ownership import get_owned_form_or_404
from app.services.response_service import submitted_in_range

logger = logging.getLogger(__name__)

DEFAULT_RANGE_DAYS = 30
MAX_TREND_DAYS = 3 * 366
RECENT_TEXT_LIMIT = 10
TOPICS_MAX_ROWS = 5000
TEXT_TYPES = {QuestionType.short_text, QuestionType.long_text}


@dataclass(slots=True)
class Scope:
    """Resolved analytics scope: the user, an optional owned form and an inclusive UTC date range."""

    user: User
    form_id: int | None
    date_from: date
    date_to: date

    def response_conditions(self) -> list[Any]:
        """SQL conditions selecting the in-scope responses."""
        if self.form_id is not None:
            conditions: list[Any] = [Response.form_id == self.form_id]
        else:
            owned = select(Form.id).where(Form.user_id == self.user.id)
            conditions = [Response.form_id.in_(owned)]
        conditions.extend(submitted_in_range(self.date_from, self.date_to))
        return conditions


def today_utc() -> date:
    """Current date in UTC."""
    return datetime.now(UTC).date()


def resolve_scope(
    db: Session, user: User, form_id: int | None, date_from: date | None, date_to: date | None
) -> Scope:
    """Validate ``form_id`` ownership (404) and apply date defaults (last 30 days ending today, UTC)."""
    if form_id is not None:
        get_owned_form_or_404(db, form_id, user)
    end = date_to or today_utc()
    if date_from is not None:
        start = date_from
    else:
        try:
            start = end - timedelta(days=DEFAULT_RANGE_DAYS - 1)
        except OverflowError:
            start = date.min
    if start > end:
        raise BadRequestError("date_from must be on or before date_to")
    if (end - start).days + 1 > MAX_TREND_DAYS:
        raise BadRequestError(f"Date range too large (max {MAX_TREND_DAYS} days)")
    return Scope(user=user, form_id=form_id, date_from=start, date_to=end)


def _round_half_away(value: float) -> int:
    """Round to the nearest integer, halves away from zero (40.5 → 41, -40.5 → -41)."""
    return int(math.copysign(math.floor(abs(value) + 0.5), value))


def _pct(part: int, whole: int) -> float:
    return round(part * 100.0 / whole, 1) if whole else 0.0


def _as_date(value: Any) -> date:
    """Normalize ``func.date`` output (str on SQLite, date on PostgreSQL) to a ``date``."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


# --------------------------------------------------------------------------- overview


def overview(db: Session, scope: Scope) -> OverviewOut:
    """Headline KPIs: totals, normalized average rating (0–5), NPS and sentiment split."""
    conditions = scope.response_conditions()

    total = db.scalar(select(func.count(Response.id)).where(*conditions)) or 0

    scale = func.coalesce(Question.scale_max, 5)
    avg_rating_raw = db.scalar(
        select(func.avg(cast(Answer.value_number, Float) * 5.0 / scale))
        .select_from(Answer)
        .join(Question, Answer.question_id == Question.id)
        .join(Response, Answer.response_id == Response.id)
        .where(*conditions, Question.type == QuestionType.rating, Answer.value_number.is_not(None))
    )
    avg_rating = round(float(avg_rating_raw), 2) if avg_rating_raw is not None else None

    nps_row = db.execute(
        select(
            func.count(Answer.id),
            func.coalesce(func.sum(case((Answer.value_number >= 9, 1), else_=0)), 0),
            func.coalesce(func.sum(case((Answer.value_number <= 6, 1), else_=0)), 0),
        )
        .select_from(Answer)
        .join(Question, Answer.question_id == Question.id)
        .join(Response, Answer.response_id == Response.id)
        .where(*conditions, Question.type == QuestionType.nps, Answer.value_number.is_not(None))
    ).one()
    nps_total, promoters, detractors = int(nps_row[0]), int(nps_row[1]), int(nps_row[2])
    nps = _round_half_away((promoters - detractors) * 100.0 / nps_total) if nps_total else None

    label_counts: dict[str, int] = {}
    for label, count in db.execute(
        select(SentimentAnalysis.label, func.count(SentimentAnalysis.id))
        .join(Response, SentimentAnalysis.response_id == Response.id)
        .where(*conditions, SentimentAnalysis.status == AnalysisStatus.completed)
        .group_by(SentimentAnalysis.label)
    ):
        if label is not None:
            label_counts[str(label)] = int(count)
    analyzed = sum(label_counts.values())

    return OverviewOut(
        total_responses=int(total),
        avg_rating=avg_rating,
        nps=nps,
        positive_pct=_pct(label_counts.get(SentimentLabel.positive, 0), analyzed),
        neutral_pct=_pct(label_counts.get(SentimentLabel.neutral, 0), analyzed),
        negative_pct=_pct(label_counts.get(SentimentLabel.negative, 0), analyzed),
        analyzed_count=analyzed,
        date_from=scope.date_from,
        date_to=scope.date_to,
    )


# --------------------------------------------------------------------------- trends


def _week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def trends(db: Session, scope: Scope, interval: Literal["day", "week"]) -> TrendsOut:
    """Responses and average sentiment score per day or ISO week (Monday), zero-filled."""
    if (scope.date_to - scope.date_from).days + 1 > MAX_TREND_DAYS:
        raise BadRequestError(f"Date range too large for trends (max {MAX_TREND_DAYS} days)")

    day_col = func.date(Response.submitted_at)
    rows = db.execute(
        select(
            day_col,
            func.count(Response.id),
            func.sum(SentimentAnalysis.score),
            func.count(SentimentAnalysis.score),
        )
        .select_from(Response)
        .outerjoin(
            SentimentAnalysis,
            and_(
                SentimentAnalysis.response_id == Response.id,
                SentimentAnalysis.status == AnalysisStatus.completed,
            ),
        )
        .where(*scope.response_conditions())
        .group_by(day_col)
    ).all()

    # bucket -> [responses, score_sum, score_count]
    buckets: dict[date, list[float]] = defaultdict(lambda: [0, 0.0, 0])
    for raw_day, responses, score_sum, score_count in rows:
        if raw_day is None:
            continue
        day = _as_date(raw_day)
        key = _week_start(day) if interval == "week" else day
        bucket = buckets[key]
        bucket[0] += int(responses)
        bucket[1] += float(score_sum or 0.0)
        bucket[2] += int(score_count or 0)

    step = timedelta(days=7 if interval == "week" else 1)
    cursor = _week_start(scope.date_from) if interval == "week" else scope.date_from
    end = _week_start(scope.date_to) if interval == "week" else scope.date_to
    points: list[TrendPoint] = []
    while cursor <= end:
        responses, score_sum, score_count = buckets.get(cursor, (0, 0.0, 0))
        points.append(
            TrendPoint(
                date=cursor,
                responses=int(responses),
                avg_score=round(score_sum / score_count, 3) if score_count else None,
            )
        )
        if date.max - cursor < step:  # avoid overflowing past 9999-12-31
            break
        cursor += step
    return TrendsOut(interval=interval, points=points)


# --------------------------------------------------------------------------- sentiment / topics / sources


def sentiment_counts(db: Session, scope: Scope) -> SentimentCountsOut:
    """Completed analyses per label plus pending/failed/skipped analyses per status."""
    counts: Counter[str] = Counter()
    for status, label, count in db.execute(
        select(SentimentAnalysis.status, SentimentAnalysis.label, func.count(SentimentAnalysis.id))
        .join(Response, SentimentAnalysis.response_id == Response.id)
        .where(*scope.response_conditions())
        .group_by(SentimentAnalysis.status, SentimentAnalysis.label)
    ):
        if status == AnalysisStatus.completed:
            if label is not None:
                counts[str(label)] += int(count)
        else:
            counts[str(status)] += int(count)
    return SentimentCountsOut(
        positive=counts["positive"],
        neutral=counts["neutral"],
        negative=counts["negative"],
        pending=counts["pending"],
        failed=counts["failed"],
        skipped=counts["skipped"],
    )


def topics(db: Session, scope: Scope, limit: int) -> TopicsOut:
    """Most frequent topics across completed analyses (counted in Python for portability).

    JSON topic arrays cannot be unnested portably, so only the most recent
    :data:`TOPICS_MAX_ROWS` analyses in scope are read.
    """
    totals: Counter[str] = Counter()
    by_label: dict[str, Counter[str]] = defaultdict(Counter)
    rows = db.execute(
        select(SentimentAnalysis.topics, SentimentAnalysis.label)
        .join(Response, SentimentAnalysis.response_id == Response.id)
        .where(*scope.response_conditions(), SentimentAnalysis.status == AnalysisStatus.completed)
        .order_by(Response.submitted_at.desc(), Response.id.desc())
        .limit(TOPICS_MAX_ROWS)
    )
    for topic_list, label in rows:
        if not isinstance(topic_list, list):
            continue
        unique = {t.strip().lower() for t in topic_list if isinstance(t, str) and t.strip()}
        for topic in unique:
            totals[topic] += 1
            if label is not None:
                by_label[topic][str(label)] += 1

    ranked = sorted(totals.items(), key=lambda item: (-item[1], item[0]))[:limit]
    return TopicsOut(
        items=[
            TopicItem(
                topic=topic,
                count=count,
                positive=by_label[topic]["positive"],
                neutral=by_label[topic]["neutral"],
                negative=by_label[topic]["negative"],
            )
            for topic, count in ranked
        ]
    )


def sources(db: Session, scope: Scope) -> SourcesOut:
    """Responses per source (link / qr)."""
    counts = {ResponseSource.link.value: 0, ResponseSource.qr.value: 0}
    for source, count in db.execute(
        select(Response.source, func.count(Response.id))
        .where(*scope.response_conditions())
        .group_by(Response.source)
    ):
        counts[str(source)] = int(count)
    return SourcesOut(link=counts["link"], qr=counts["qr"])


# --------------------------------------------------------------------------- per-question


def question_stats(db: Session, scope: Scope, question_id: int) -> QuestionStatsOut:
    """Answer distribution (rating / NPS / choices) or recent text answers for one owned question."""
    question = db.scalar(
        select(Question)
        .join(Form, Question.form_id == Form.id)
        .where(Question.id == question_id, Form.user_id == scope.user.id)
    )
    if question is None or (scope.form_id is not None and question.form_id != scope.form_id):
        raise NotFoundError("Question")

    base_conditions = [
        Answer.question_id == question.id,
        *submitted_in_range(scope.date_from, scope.date_to),
    ]
    distribution: list[DistributionItem] = []
    recent_text: list[str] = []

    if question.type in TEXT_TYPES:
        total = (
            db.scalar(
                select(func.count(Answer.id))
                .join(Response, Answer.response_id == Response.id)
                .where(*base_conditions)
            )
            or 0
        )
        recent_text = [
            text
            for text in db.scalars(
                select(Answer.value_text)
                .join(Response, Answer.response_id == Response.id)
                .where(*base_conditions, Answer.value_text.is_not(None))
                .order_by(Response.submitted_at.desc(), Response.id.desc())
                .limit(RECENT_TEXT_LIMIT)
            )
            if text
        ]
    else:
        total = (
            db.scalar(
                select(func.count(Answer.id))
                .join(Response, Answer.response_id == Response.id)
                .where(*base_conditions)
            )
            or 0
        )
        counter: Counter[str] = Counter()
        if question.type in (QuestionType.rating, QuestionType.nps, QuestionType.single_choice):
            # Aggregate in SQL: one row per distinct value.
            value_col = (
                Answer.value_text if question.type == QuestionType.single_choice else Answer.value_number
            )
            for value, count in db.execute(
                select(value_col, func.count(Answer.id))
                .join(Response, Answer.response_id == Response.id)
                .where(*base_conditions, value_col.is_not(None))
                .group_by(value_col)
            ):
                if value is not None and value != "":
                    counter[str(value)] += int(count)
        else:
            # multiple_choice: JSON arrays cannot be unnested portably, count in Python.
            for picked in db.scalars(
                select(Answer.value_choices)
                .join(Response, Answer.response_id == Response.id)
                .where(*base_conditions)
            ):
                if isinstance(picked, list):
                    for choice in picked:
                        counter[str(choice)] += 1
        if question.type == QuestionType.rating:
            values = [str(v) for v in range(1, (question.scale_max or 5) + 1)]
        elif question.type == QuestionType.nps:
            values = [str(v) for v in range(0, 11)]
        else:
            values = [str(c) for c in (question.choices or [])]
            # keep values answered under since-renamed/removed choices visible at the end
            values += sorted(v for v in counter if v not in set(values))
        distribution = [DistributionItem(value=v, count=counter[v]) for v in values]

    return QuestionStatsOut(
        question_id=question.id,
        form_id=question.form_id,
        type=question.type,
        label=question.label,
        total_answers=int(total),
        distribution=distribution,
        recent_text=recent_text,
    )
